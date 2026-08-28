import { z } from 'zod';
import { NextResponse } from 'next/server';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requestActorInfo } from '@/lib/security/request-info';
import { requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { serverEnv } from '@/lib/env/server';

const JobStatusSchema = z.enum(['PENDING', 'ACCEPTED', 'TRAVELING', 'IN_PROGRESS', 'PAUSED', 'COMPLETED', 'CANCELLED', 'FAILED']);

export const GET = defineRoute({}, async ({ requestId, request }) => {
  const viewer = await requireViewerCan('job:read');
  const where: Record<string, unknown> = { organizationId: viewer.organizationId };

  const status = new URLSearchParams(new URL(request.url).search).get('status');
  if (status) where.status = status;

  const jobs = await prisma.job.findMany({
    where,
    orderBy: { assignedAt: 'desc' },
    select: {
      id: true,
      reference: true,
      status: true,
      version: true,
      scheduledFor: true,
      assignedAt: true,
      acceptedAt: true,
      startedAt: true,
      pausedAt: true,
      completedAt: true,
      workedMinutes: true,
      resolutionNotes: true,
      aiSummary: true,
      failureReason: true,
      createdAt: true,
      serviceRequest: {
        select: {
          id: true,
          reference: true,
          title: true,
          description: true,
          priority: true,
          customer: { select: { id: true, name: true, companyName: true } },
        },
      },
      technician: {
        select: {
          id: true,
          user: { select: { id: true, name: true, email: true, phone: true } },
        },
      },
      notes: {
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          body: true,
          customerVisible: true,
          createdOffline: true,
          clientCreatedAt: true,
          createdAt: true,
          author: { select: { id: true, name: true } },
        },
      },
      parts: {
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          sku: true,
          quantity: true,
          unitCost: true,
          createdOffline: true,
        },
      },
    },
  });

  const response = successResponse({ jobs });
  response.headers.set('x-request-id', requestId);
  return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
});

export const PATCH = defineRoute(
  { body: z.object({ id: z.string().min(1), status: JobStatusSchema, version: z.number().int().positive() }) },
  async ({ body, requestId, request }) => {
    const viewer = await requireViewerCan('job:progress');
    const actor = requestActorInfo({ headers: request.headers });

    const existing = await prisma.job.findFirst({
      where: { id: body.id, organizationId: viewer.organizationId },
      select: { id: true, version: true, status: true },
    });

    if (!existing) {
      const response = NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Job not found.' } }, { status: 404 });
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    if (existing.version !== body.version) {
      const response = NextResponse.json({ error: { code: 'CONFLICT', message: 'Job was modified by another user. Refresh and try again.' } }, { status: 409 });
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    const data: Record<string, unknown> = { status: body.status, version: { increment: 1 } };

    switch (body.status) {
      case 'ACCEPTED':
        data.acceptedAt = new Date();
        break;
      case 'IN_PROGRESS':
        data.startedAt = new Date();
        break;
      case 'PAUSED':
        data.pausedAt = new Date();
        break;
      case 'COMPLETED':
        data.completedAt = new Date();
        break;
      case 'CANCELLED':
        data.cancelledAt = new Date();
        break;
    }

    const updated = await prisma.job.update({
      where: { id: body.id },
      data,
      select: { id: true, reference: true, status: true, version: true },
    });

    await prisma.auditLog.create({
      data: {
        organizationId: viewer.organizationId,
        actorUserId: viewer.id,
        actorRole: viewer.role,
        actorLabel: viewer.name,
        action: 'job.status_changed',
        entityType: 'Job',
        entityId: updated.id,
        summary: `Status changed to ${updated.status}`,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
    });

    const response = successResponse({ job: updated });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  },
);
