/**
 * Client-side Web Push subscription manager.
 *
 * Handles:
 * - Checking push support and permission state
 * - Requesting push permission
 * - Subscribing to push notifications
 * - Unsubscribing from push notifications
 * - Registering the subscription with the server
 *
 * This module only runs in the browser (uses navigator and serviceWorker).
 */

import { clientEnv } from '@/lib/env/client';

// ============================ types =========================================

export type PushPermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export type SubscriptionResult =
  | { ok: true; endpoint: string }
  | { ok: false; reason: string };

// ============================ support check =================================

/**
 * Check if the browser supports Web Push.
 */
export function isPushSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    Boolean(clientEnv.NEXT_PUBLIC_VAPID_PUBLIC_KEY)
  );
}

/**
 * Get the current permission state without prompting.
 */
export function getPushPermissionState(): PushPermissionState {
  if (!isPushSupported()) return 'unsupported';
  return Notification.permission as PushPermissionState;
}

// ============================ subscribe =====================================

/**
 * Request push permission and subscribe.
 *
 * Flow:
 * 1. Check support
 * 2. Request permission (shows browser prompt if needed)
 * 3. Register service worker if not already registered
 * 4. Subscribe to push
 * 5. Send subscription to server
 *
 * Returns the subscription result or an error.
 */
export async function subscribeToPush(): Promise<SubscriptionResult> {
  if (!isPushSupported()) {
    return { ok: false, reason: 'Push notifications are not supported in this browser.' };
  }

  // Request permission.
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, reason: 'Push notification permission was denied.' };
  }

  const vapidPublicKey = clientEnv.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapidPublicKey) {
    return { ok: false, reason: 'Push notifications are not configured on the server.' };
  }

  try {
    // Register service worker.
    const registration = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;

    // Subscribe to push.
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });

    const subscriptionJson = subscription.toJSON();
    if (!subscriptionJson.endpoint || !subscriptionJson.keys) {
      return { ok: false, reason: 'Push subscription is incomplete.' };
    }

    // Send to server.
    const deviceIdentifier = getDeviceIdentifier();
    const response = await fetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint: subscriptionJson.endpoint,
        keys: subscriptionJson.keys,
        deviceIdentifier,
        platform: 'WEB',
        label: getDeviceLabel(),
      }),
    });

    if (!response.ok) {
      return { ok: false, reason: 'Failed to register push subscription with server.' };
    }

    return { ok: true, endpoint: subscriptionJson.endpoint };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return { ok: false, reason: `Push subscription failed: ${message}` };
  }
}

// ============================ unsubscribe ===================================

/**
 * Unsubscribe from push notifications.
 */
export async function unsubscribeFromPush(): Promise<boolean> {
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return true;

    await subscription.unsubscribe();
    return true;
  } catch {
    return false;
  }
}

/**
 * Check if the user is currently subscribed.
 */
export async function isSubscribedToPush(): Promise<boolean> {
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    return subscription !== null;
  } catch {
    return false;
  }
}

// ============================ helpers =======================================

/**
 * Generate a stable device identifier from browser fingerprint.
 * Stored in localStorage so it persists across sessions.
 */
function getDeviceIdentifier(): string {
  const storageKey = 'ai-fieldops-device-id';
  let id = localStorage.getItem(storageKey);
  if (id) return id;

  // Generate a random ID. A real app might use a fingerprint hash,
  // but a UUID is sufficient for the offline sync use case.
  id = crypto.randomUUID();
  localStorage.setItem(storageKey, id);
  return id;
}

function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Unknown device';
  const ua = navigator.userAgent;
  if (/android/i.test(ua)) return 'Android device';
  if (/iphone|ipad/i.test(ua)) return 'iOS device';
  return `Web browser (${navigator.platform})`;
}

/**
 * Convert a VAPID public key from base64url to Uint8Array.
 * Required by the Push API.
 */
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
