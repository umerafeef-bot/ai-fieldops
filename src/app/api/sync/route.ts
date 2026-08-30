import { z } from 'zod';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requireViewer } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { serverEnv } from '@/lib/env/server';
import { validationError } from '@/lib/errors';

/**
 * Batch sync endpoint.
 *
 * Accepts an array of offline mutations, applies them idempotently, and returns
 * the result of each. Designed for the offline sync engine (Day 5): one POST
 * carries many mutations, each identified by an idempotency key so retries are
 * safe and concurrent submissions from different devices are conflict-detected.
 *
 * The response is always 200 with per-operation results, even when some operations
 * fail — a 4xx/5xx for the batch would leave the client guessing which mutations
 * succeeded and which did not.
 */

const OperationSchema = z.object({
  idempotencyKey: z.string().uuid(),    entityType: z.enum(['job', 'job_note', 'job_part', 'attachment']),
  entityId: z.string().nullable().optional(),
  operation: z.enum(['create', 'update', 'delete']),
  payload: z.record(z.unknown()),
  baseVersion: z.number().int().nullable().optional(),
  clientCreatedAt: z.string().datetime(),
});

const SyncBatchSchema = z.object({
  operations: z.array(OperationSchema).min(1).max(50),
});

type OperationResult = {
  idempotencyKey: string;
  status: 'applied' | 'conflict' | 'failed';
  serverVersion?: number;
  error?: string;
};

export const POST = defineRoute(
  { body: SyncBatchSchema },
  async ({ body, requestId, logger }) => {
    const viewer = await requireViewer();

    const results: OperationResult[] = [];

    for (const op of body.operations) {
      // Check idempotency — has this exact mutation been applied before?
      const existing = await prisma.syncOperation.findUnique({
        where: { idempotencyKey: op.idempotencyKey },
        select: { id: true, status: true },
      });

      if (existing && existing.status === 'APPLIED') {
        results.push({ idempotencyKey: op.idempotencyKey, status: 'applied' });
        continue;
      }

      try {
        const result = await applyOperation(viewer, op);
        results.push(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        logger.warn('sync operation failed', { idempotencyKey: op.idempotencyKey, error: message });
        results.push({
          idempotencyKey: op.idempotencyKey,
          status: 'failed',
          error: 'That change could not be applied. It has been saved for retry.',
        });

        // Record the failed attempt.
        await prisma.syncOperation.upsert({
          where: { idempotencyKey: op.idempotencyKey },
          create: {
            organizationId: viewer.organizationId,
            userId: viewer.id,
            deviceId: 'web',
            idempotencyKey: op.idempotencyKey,
            entityType: op.entityType === 'job' ? 'JOB' : op.entityType === 'job_note' ? 'JOB_NOTE' : op.entityType === 'job_part' ? 'JOB_PART' : 'ATTACHMENT',
            entityId: op.entityId ?? undefined,
            operation: op.operation === 'create' ? 'CREATE' : op.operation === 'update' ? 'UPDATE' : 'DELETE',
            // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
            payload: op.payload as object,
            baseVersion: op.baseVersion ?? undefined,
            status: 'FAILED',
            clientCreatedAt: new Date(op.clientCreatedAt),
            lastError: message,
          },
          update: {
            status: 'FAILED',
            attempts: { increment: 1 },
            lastError: message,
          },
        });
      }
    }

    const pending = await prisma.syncOperation.count({
      where: { organizationId: viewer.organizationId, status: 'PENDING' },
    });

    const response = successResponse({ results, pending });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  },
);

// ============================ operation application =========================

async function applyOperation(
  viewer: { id: string; organizationId: string; role: string },
  op: z.infer<typeof OperationSchema>,
): Promise<OperationResult> {
  const base: Omit<OperationResult, 'status'> = { idempotencyKey: op.idempotencyKey };

  // Record the sync operation.
  await prisma.syncOperation.create({
    data: {
      organizationId: viewer.organizationId,
      userId: viewer.id,
      deviceId: 'web',
      idempotencyKey: op.idempotencyKey,
      entityType: op.entityType === 'job' ? 'JOB' : op.entityType === 'job_note' ? 'JOB_NOTE' : op.entityType === 'job_part' ? 'JOB_PART' : 'ATTACHMENT',
      entityId: op.entityId,
      operation: op.operation === 'create' ? 'CREATE' : op.operation === 'update' ? 'UPDATE' : 'DELETE',
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      payload: op.payload as object,
      baseVersion: op.baseVersion ?? undefined,
      status: 'PROCESSING',
      clientCreatedAt: new Date(op.clientCreatedAt),
    },
  });

  switch (op.entityType) {
    case 'job':
      return applyJobOperation(viewer, op, base);
    case 'job_note':
      return applyJobNoteOperation(viewer, op, base);
    case 'job_part':
      return applyJobPartOperation(viewer, op, base);
    case 'attachment':
      return applyAttachmentOperation(viewer, op, base);
    default:
      throw validationError(`Unknown entity type: ${String(op.entityType)}`);
  }
}

async function applyJobOperation(
  viewer: { id: string; organizationId: string },
  op: z.infer<typeof OperationSchema>,
  base: Omit<OperationResult, 'status'>,
): Promise<OperationResult> {
  if (op.operation === 'update' && op.entityId) {
    const job = await prisma.job.findFirst({
      where: { id: op.entityId, organizationId: viewer.organizationId },
      select: { id: true, version: true },
    });

    if (!job) throw validationError('Job not found');
    if (op.baseVersion !== null && op.baseVersion !== undefined && job.version !== op.baseVersion) {
      // Version conflict — record it and report.
      await prisma.syncOperation.update({
        where: { idempotencyKey: op.idempotencyKey },
        data: { status: 'CONFLICT', resolution: 'MANUAL_REVIEW' },
      });
      return { ...base, status: 'conflict', serverVersion: job.version, error: 'Job changed while offline' };
    }

    // Apply scalar field updates (status, notes, etc.)
    const allowed: Record<string, unknown> = {};
    const p = op.payload;
    if (typeof p.status === 'string') allowed.status = p.status;
    if (typeof p.resolutionNotes === 'string') allowed.resolutionNotes = p.resolutionNotes;
    if (typeof p.workedMinutes === 'number') allowed.workedMinutes = p.workedMinutes;
    if (typeof p.startedAt === 'string') allowed.startedAt = new Date(p.startedAt);
    if (typeof p.completedAt === 'string') allowed.completedAt = new Date(p.completedAt);

    await prisma.job.update({
      where: { id: op.entityId },
      data: { ...allowed, version: { increment: 1 } },
    });

    await prisma.syncOperation.update({
      where: { idempotencyKey: op.idempotencyKey },
      data: { status: 'APPLIED', processedAt: new Date() },
    });

    return { ...base, status: 'applied', serverVersion: (job.version ?? 1) + 1 };
  }

  throw validationError('Job update requires entityId');
}

async function applyJobNoteOperation(
  viewer: { id: string; organizationId: string },
  op: z.infer<typeof OperationSchema>,
  base: Omit<OperationResult, 'status'>,
): Promise<OperationResult> {
  const p = op.payload;

  if (op.operation === 'create') {
    // Append-only: always create, idempotency prevents duplicates.
    const note = await prisma.jobNote.create({
      data: {
        jobId: p.jobId as string,
        authorId: viewer.id,
        body: p.body as string,
        customerVisible: (p.customerVisible as boolean) ?? false,
        createdOffline: true,
        clientCreatedAt: new Date(op.clientCreatedAt),
      },
    });

    await prisma.syncOperation.update({
      where: { idempotencyKey: op.idempotencyKey },
      data: { status: 'APPLIED', processedAt: new Date(), entityId: note.id },
    });

    return { ...base, status: 'applied' };
  }

  throw validationError('Job notes only support create operations');
}

async function applyJobPartOperation(
  viewer: { id: string; organizationId: string },
  op: z.infer<typeof OperationSchema>,
  base: Omit<OperationResult, 'status'>,
): Promise<OperationResult> {
  const p = op.payload;

  if (op.operation === 'create') {
    const part = await prisma.jobPart.create({
      data: {
        jobId: p.jobId as string,
        name: p.name as string,
        sku: (p.sku as string) ?? null,
        quantity: (p.quantity as number) ?? 1,
        createdOffline: true,
        clientCreatedAt: new Date(op.clientCreatedAt),
      },
    });

    await prisma.syncOperation.update({
      where: { idempotencyKey: op.idempotencyKey },
      data: { status: 'APPLIED', processedAt: new Date(), entityId: part.id },
    });

    return { ...base, status: 'applied' };
  }

  throw validationError('Job parts only support create operations');
}

function applyAttachmentOperation(
  _viewer: { id: string; organizationId: string },
  _op: z.infer<typeof OperationSchema>,
  _base: Omit<OperationResult, 'status'>,
): never {
  // Attachments require file upload, not JSON sync.
  // Deferred to file upload endpoint; the mutation is recorded but not applied.
  throw validationError('Attachment sync requires the file upload endpoint');
}
