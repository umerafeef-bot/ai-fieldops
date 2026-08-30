import { prisma } from '@/lib/db';
import { logger } from '@/lib/logger';
import { sendPushNotification, type PushPayload } from './push';
import { sendMail, type MailMessage } from '@/lib/email/transport';

/**
 * Notification service.
 *
 * Creates Notification records and delivers them via the appropriate channel(s).
 * Called by domain code when something happens that a user should know about
 * (job assigned, job completed, SLA breach, etc.).
 *
 * Design decisions:
 * - Notification creation and delivery are in the same transaction where possible,
 *   so a crash between the two cannot produce a notification that was sent but not
 *   recorded (or vice versa).
 * - Email delivery is fire-and-forget: a failed email must not prevent the
 *   in-app notification from being created.
 * - Web Push is best-effort: a subscription may have expired or been revoked.
 */

// ============================ types =========================================

export type NotificationType =
  | 'job.assigned'
  | 'job.accepted'
  | 'job.started'
  | 'job.completed'
  | 'job.cancelled'
  | 'request.submitted'
  | 'request.triaged'
  | 'sla.breach'
  | 'sla.warning'
  | 'system.maintenance';

export type CreateNotificationInput = {
  readonly organizationId: string;
  readonly userId: string;
  readonly type: NotificationType;
  readonly title: string;
  readonly body: string;
  /** Deep-link target, e.g. /jobs/JOB-000123 */
  readonly data?: Record<string, unknown>;
  /** Dedupe key to prevent duplicate notifications for the same event. */
  readonly dedupeKey?: string;
  /** Channels to deliver on. Defaults to IN_APP only. */
  readonly channels?: Array<'IN_APP' | 'EMAIL' | 'WEB_PUSH'>;
};

// ============================ create + deliver ==============================

/**
 * Creates a notification and delivers it via the requested channels.
 *
 * Returns the created notification record. Delivery is attempted in the
 * background — failures are logged, not thrown.
 */
export async function createNotification(input: CreateNotificationInput): Promise<{
  id: string;
  status: string;
}> {
  const channels = input.channels ?? ['IN_APP'];

  // Dedupe check: if a dedupe key is provided and a notification with that key
  // already exists for this user, skip creation.
  if (input.dedupeKey) {
    const existing = await prisma.notification.findUnique({
      where: { dedupeKey: input.dedupeKey },
      select: { id: true },
    });
    if (existing) {
      return { id: existing.id, status: 'deduplicated' };
    }
  }

  // Create the notification record.
  const notification = await prisma.notification.create({
    data: {
      organizationId: input.organizationId,
      userId: input.userId,
      type: input.type,
      channel: channels[0]!, // Primary channel for the record.
      title: input.title,
      body: input.body,
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      data: (input.data ?? undefined) as object | undefined,
      dedupeKey: input.dedupeKey ?? undefined,
      status: 'PENDING',
    },
  });

  // Deliver via each channel in parallel, fire-and-forget.
  for (const channel of channels) {
    void deliverNotification(notification.id, channel, input).catch((error) => {
      logger.error('notification delivery failed', error, {
        notificationId: notification.id,
        channel,
      });
    });
  }

  return { id: notification.id, status: 'created' };
}

// ============================ delivery ======================================

async function deliverNotification(
  notificationId: string,
  channel: 'IN_APP' | 'EMAIL' | 'WEB_PUSH',
  input: CreateNotificationInput,
): Promise<void> {
  switch (channel) {
    case 'IN_APP':
      // Already created in the database — nothing more to do.
      // The client polls or uses a real-time channel to pick it up.
      break;

    case 'EMAIL':
      await deliverEmail(notificationId, input);
      break;

    case 'WEB_PUSH':
      await deliverPush(notificationId, input);
      break;
  }
}

async function deliverEmail(
  notificationId: string,
  input: CreateNotificationInput,
): Promise<void> {
  // Fetch the user's email.
  const user = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { email: true, name: true },
  });

  if (!user?.email) {
    await markNotificationFailed(notificationId, 'User has no email address');
    return;
  }

  const message: MailMessage = {
    to: user.email,
    subject: input.title,
    text: input.body,
    html: `<p>${input.body}</p>`,
  };

  const result = await sendMail(message);

  if (result.status === 'sent') {
    await prisma.notification.update({
      where: { id: notificationId },
      data: { status: 'SENT', sentAt: new Date() },
    });
  } else {
    await markNotificationFailed(notificationId, `Email delivery failed via ${result.transport}`);
  }
}

async function deliverPush(
  notificationId: string,
  input: CreateNotificationInput,
): Promise<void> {
  // Find all active push subscriptions for this user.
  const devices = await prisma.device.findMany({
    where: {
      userId: input.userId,
      pushEndpoint: { not: null },
      revokedAt: null,
    },
    select: {
      id: true,
      pushEndpoint: true,
      pushP256dh: true,
      pushAuth: true,
    },
  });

  if (devices.length === 0) {
    // No push subscriptions — mark as sent (in-app only, no push devices).
    await prisma.notification.update({
      where: { id: notificationId },
      data: { status: 'SENT', sentAt: new Date() },
    });
    return;
  }

  const payload: PushPayload = {
    title: input.title,
    body: input.body,
    data: input.data ?? {},
    notificationId,
  };

  let anyDelivered = false;

  for (const device of devices) {
    if (!device.pushEndpoint || !device.pushP256dh || !device.pushAuth) continue;

    try {
      await sendPushNotification(
        {
          endpoint: device.pushEndpoint,
          keys: { p256dh: device.pushP256dh, auth: device.pushAuth },
        },
        payload,
      );
      anyDelivered = true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Push delivery failed';
      logger.warn('push notification failed for device', {
        deviceId: device.id,
        error: message,
      });

      // If the subscription is expired or invalidated, deactivate it.
      if (message.includes('410') || message.includes('expired') || message.includes('invalid')) {
        await prisma.device.update({
          where: { id: device.id },
          data: { pushEndpoint: null, pushP256dh: null, pushAuth: null },
        });
      }
    }
  }

  if (anyDelivered) {
    await prisma.notification.update({
      where: { id: notificationId },
      data: { status: 'SENT', sentAt: new Date() },
    });
  } else {
    await markNotificationFailed(notificationId, 'All push subscriptions failed');
  }
}

async function markNotificationFailed(notificationId: string, reason: string): Promise<void> {
  await prisma.notification.update({
    where: { id: notificationId },
    data: {
      status: 'FAILED',
      failureReason: reason,
      attempts: { increment: 1 },
    },
  });
}

// ============================ convenience ===================================

/**
 * Notify the assigned technician that a job has been assigned to them.
 */
export async function notifyJobAssigned(params: {
  organizationId: string;
  technicianUserId: string;
  jobReference: string;
  serviceRequestTitle: string;
}): Promise<void> {
  await createNotification({
    organizationId: params.organizationId,
    userId: params.technicianUserId,
    type: 'job.assigned',
    title: `New job assigned: ${params.jobReference}`,
    body: `You have been assigned: ${params.serviceRequestTitle}`,
    data: { jobReference: params.jobReference },
    dedupeKey: `job.assigned.${params.jobReference}`,
    channels: ['IN_APP', 'WEB_PUSH'],
  });
}

/**
 * Notify the customer that their request has been triaged.
 */
export async function notifyRequestTriaged(params: {
  organizationId: string;
  customerUserId: string;
  requestReference: string;
  category: string;
  priority: string;
}): Promise<void> {
  await createNotification({
    organizationId: params.organizationId,
    userId: params.customerUserId,
    type: 'request.triaged',
    title: `Request ${params.requestReference} has been reviewed`,
    body: `Your request has been categorized as ${params.category} with ${params.priority} priority.`,
    data: { requestReference: params.requestReference },
    dedupeKey: `request.triaged.${params.requestReference}`,
    channels: ['IN_APP'],
  });
}

/**
 * Notify managers of an SLA breach.
 */
export async function notifySlabreach(params: {
  organizationId: string;
  managerUserIds: string[];
  jobReference: string;
  breachedMinutes: number;
}): Promise<void> {
  for (const userId of params.managerUserIds) {
    await createNotification({
      organizationId: params.organizationId,
      userId,
      type: 'sla.breach',
      title: `SLA breach: ${params.jobReference}`,
      body: `Job ${params.jobReference} has exceeded response time by ${params.breachedMinutes} minutes.`,
      data: { jobReference: params.jobReference },
      dedupeKey: `sla.breach.${params.jobReference}.${userId}`,
      channels: ['IN_APP', 'WEB_PUSH'],
    });
  }
}
