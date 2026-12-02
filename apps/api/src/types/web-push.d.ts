/**
 * Types for the parts of web-push 4 (ESM, ships no typings) that QG uses. We only build the
 * signed, encrypted request with it and send it ourselves with fetch.
 */
declare module 'web-push' {
  export interface PushSubscription {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }

  export interface VapidDetails {
    subject: string;
    publicKey: string;
    privateKey: string;
  }

  export interface RequestOptions {
    vapidDetails?: VapidDetails;
    /** Seconds the push service keeps the message for an offline device. */
    TTL?: number;
    urgency?: 'very-low' | 'low' | 'normal' | 'high';
    /** Messages with the same topic replace each other while undelivered. */
    topic?: string;
    contentEncoding?: 'aesgcm' | 'aes128gcm';
  }

  export interface RequestDetails {
    method: 'POST';
    headers: Record<string, string | number>;
    body: Buffer | null;
    endpoint: string;
  }

  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
  export function generateRequestDetails(
    subscription: PushSubscription,
    payload?: string | Buffer | null,
    options?: RequestOptions,
  ): RequestDetails;
}
