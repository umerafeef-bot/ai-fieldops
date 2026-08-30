import { z } from 'zod';
import { defineRoute } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { withSecureHeaders, applyHsts } from '@/lib/security/headers';
import { requireViewer, requireViewerCan } from '@/lib/auth/context';
import { prisma } from '@/lib/db';
import { serverEnv } from '@/lib/env/server';

/**
 * GET /api/notifications — list notifications for the current user.
 *
 * Supports pagination via cursor (the last notification's createdAt) and
 * filtering by read/unread status.
 */
export const GET = defineRoute(
  { query: z.object({ cursor: z.string().optional(), unread: z.enum(['true', 'false']).optional() }) },
  async ({ query, requestId }) => {
    const viewer = await requireViewerCan('notification:read');

    const where: Record<string, unknown> = {
      userId: viewer.id,
      organizationId: viewer.organizationId,
    };

    if (query?.unread === 'true') {
      where.readAt = null;
    } else if (query?.unread === 'false') {
      where.readAt = { not: null };
    }

    if (query?.cursor) {
      where.createdAt = { lt: new Date(query.cursor) };
    }

    const notifications = await prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        type: true,
        title: true,
        body: true,
        data: true,
        channel: true,
        readAt: true,
        createdAt: true,
      },
    });

    const unreadCount = await prisma.notification.count({
      where: { userId: viewer.id, organizationId: viewer.organizationId, readAt: null },
    });

    const response = successResponse({
      notifications,
      unreadCount,
      hasMore: notifications.length === 50,
    });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  },
);

/**
 * POST /api/notifications — register a Web Push subscription.
 *
 * The client calls this after the user grants push permission. The subscription
 * is stored per-device so multiple browsers/handsets can each receive push.
 */
const SubscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
  deviceIdentifier: z.string().min(1).max(200),
  platform: z.enum(['WEB', 'IOS', 'ANDROID', 'UNKNOWN']).default('WEB'),
  label: z.string().max(100).optional(),
});

export const POST = defineRoute(
  { body: SubscribeSchema },
  async ({ body, requestId }) => {
    const viewer = await requireViewer();

    // Upsert the device record with the push subscription.
    const device = await prisma.device.upsert({
      where: {
        userId_deviceIdentifier: {
          userId: viewer.id,
          deviceIdentifier: body.deviceIdentifier,
        },
      },
      create: {
        organizationId: viewer.organizationId,
        userId: viewer.id,
        deviceIdentifier: body.deviceIdentifier,
        platform: body.platform,
        label: body.label,
        pushEndpoint: body.endpoint,
        pushP256dh: body.keys.p256dh,
        pushAuth: body.keys.auth,
      },
      update: {
        pushEndpoint: body.endpoint,
        pushP256dh: body.keys.p256dh,
        pushAuth: body.keys.auth,
        lastSeenAt: new Date(),
      },
      select: { id: true },
    });

    const response = successResponse({ deviceId: device.id });
    response.headers.set('x-request-id', requestId);
    return withSecureHeaders(applyHsts(response, serverEnv.isProduction));
  },
);
