import webPush from 'web-push';
import { serverEnv } from '@/lib/env/server';
import { logger } from '@/lib/logger';

/**
 * Web Push delivery.
 *
 * Uses the `web-push` library with VAPID authentication. The VAPID keypair is
 * generated once (npx web-push generate-vapid-keys) and stored in environment
 * variables. The public key goes to the client; the private key stays server-only.
 *
 * The push subscription is stored per-device in the Device table. This module
 * only handles the delivery — subscription management is in push-manager.ts.
 */

// ============================ types =========================================

export type PushSubscription = {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
};

export type PushPayload = {
  title: string;
  body: string;
  data: Record<string, unknown>;
  notificationId?: string;
};

// ============================ VAPID setup ===================================

let vapidConfigured = false;

function ensureVapidConfigured(): void {
  if (vapidConfigured) return;

  if (!serverEnv.VAPID_PRIVATE_KEY || !serverEnv.VAPID_SUBJECT) {
    throw new Error(
      'Web Push is not configured. Set VAPID_PRIVATE_KEY and VAPID_SUBJECT in your .env.',
    );
  }

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';

  webPush.setVapidDetails(
    serverEnv.VAPID_SUBJECT,
    publicKey,
    serverEnv.VAPID_PRIVATE_KEY,
  );

  vapidConfigured = true;
}

// ============================ delivery ======================================

/**
 * Send a push notification to a single subscription.
 *
 * Throws on failure so the caller can decide whether to retry or deactivate
 * the subscription. The error message includes the HTTP status code from the
 * push service (e.g. 410 Gone for expired subscriptions).
 */
export async function sendPushNotification(
  subscription: PushSubscription,
  payload: PushPayload,
): Promise<void> {
  ensureVapidConfigured();

  const message = JSON.stringify({
    title: payload.title,
    body: payload.body,
    data: payload.data,
    notificationId: payload.notificationId,
  });

  try {
    await webPush.sendNotification(
      subscription,
      message,
      {
        TTL: 60 * 60, // 1 hour
      },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown push error';
    logger.error('web push delivery failed', error, {
      endpoint: subscription.endpoint.slice(0, 50) + '...',
    });
    throw new Error(message);
  }
}

/**
 * Generate VAPID keys (for setup / key rotation).
 *
 * Returns the public and private keys as base64url strings.
 * This is a utility — not called at runtime.
 */
export function generateVapidKeys(): { publicKey: string; privateKey: string } {
  return webPush.generateVAPIDKeys();
}
