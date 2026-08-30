declare module 'web-push' {
  interface PushSubscription {
    endpoint: string;
    keys: {
      p256dh: string;
      auth: string;
    };
  }

  interface NotificationOptions {
    TTL?: number;
    urgency?: string;
    topic?: string;
  }

  interface VapidDetails {
    subject: string;
    publicKey: string;
    privateKey: string;
  }

  function setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
  function generateVAPIDKeys(): { publicKey: string; privateKey: string };
  function sendNotification(
    subscription: PushSubscription,
    payload: string | Buffer,
    options?: NotificationOptions,
  ): Promise<{ statusCode: number; body: string }>;

  export { setVapidDetails, generateVAPIDKeys, sendNotification };
  export type { PushSubscription, NotificationOptions, VapidDetails };
}
