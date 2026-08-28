import { z } from 'zod';
import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requestActorInfo } from '@/lib/security/request-info';
import { requireViewerCan } from '@/lib/auth/context';
import { getQueueSnapshot, assignNextWaiting } from '@/lib/queue/service';
import { prisma } from '@/lib/db';
import { serverEnv } from '@/lib/env/server';

export const GET = defineRoute({}, async ({ requestId }) => {
  const viewer = await requireViewerCan('queue:read');
  const snapshot = await getQueueSnapshot(viewer.organizationId);
  const response = successResponse({ snapshot });
  response.headers.set('x-request-id', requestId);
  return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
});

export const POST = defineRoute(
  { body: z.object({ technicianId: z.string().min(1) }) },
  async ({ body, requestId, request }) => {
    const viewer = await requireViewerCan('queue:manage');
    const actor = requestActorInfo({ headers: request.headers });

    const result = await assignNextWaiting({
      organizationId: viewer.organizationId,
      technicianId: body.technicianId,
      assignedById: viewer.id,
    });

    if (!result) {
      const response = NextResponse.json({ error: { code: 'EMPTY_QUEUE', message: 'No items waiting in the queue.' } }, { status: 400 });
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    await prisma.auditLog.create({
      data: {
        organizationId: viewer.organizationId,
        actorUserId: viewer.id,
        actorRole: viewer.role,
        actorLabel: viewer.name,
        action: 'queue.assigned',
        entityType: 'Job',
        entityId: result.jobId,
        summary: `Assigned from queue to technician ${body.technicianId}`,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
    });

    const response = successResponse({ jobId: result.jobId, queueItemId: result.queueItemId });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  },
);
