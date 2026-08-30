import { z } from 'zod';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requireViewer } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { serverEnv } from '@/lib/env/server';
import { notFoundError } from '@/lib/errors';

/**
 * PATCH /api/notifications/[id]/read — mark a single notification as read.
 *
 * Idempotent: marking an already-read notification is a no-op.
 */
export const PATCH = defineRoute(
  { params: z.object({ id: z.string().min(1) }) },
  async ({ params, requestId }) => {
    const viewer = await requireViewer();

    const notification = await prisma.notification.findFirst({
      where: {
        id: params.id,
        userId: viewer.id,
        organizationId: viewer.organizationId,
      },
      select: { id: true, readAt: true },
    });

    if (!notification) throw notFoundError('Notification');

    // Already read — idempotent no-op.
    if (notification.readAt) {
      const response = successResponse({ id: notification.id, readAt: notification.readAt });
      response.headers.set('x-request-id', requestId);
      return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
    }

    const updated = await prisma.notification.update({
      where: { id: params.id },
      data: { readAt: new Date() },
      select: { id: true, readAt: true },
    });

    const response = successResponse({ id: updated.id, readAt: updated.readAt });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  },
);
