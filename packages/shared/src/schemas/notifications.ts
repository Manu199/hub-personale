import { z } from 'zod';

// --- Web Push -------------------------------------------------------------------------------

export const vapidKeySchema = z.object({ publicKey: z.string() });

/** `PushSubscription.toJSON()` as sent by the browser. */
export const pushSubscriptionInputSchema = z.object({
  endpoint: z.url({ protocol: /^https$/, error: 'Indirizzo push non valido.' }).max(2048),
  keys: z.object({
    p256dh: z.string().min(1).max(256),
    auth: z.string().min(1).max(64),
  }),
});
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionInputSchema>;

export const pushUnsubscribeSchema = z.object({ endpoint: z.string().max(2048) });

export const pushDeviceSchema = z.object({
  id: z.number().int(),
  /** Readable device name derived from the user agent ("Safari su iPhone"). */
  device: z.string(),
  /** Push service host, e.g. "web.push.apple.com". */
  service: z.string(),
  createdAt: z.iso.datetime(),
  lastOkAt: z.iso.datetime().nullable(),
  failCount: z.number().int(),
  /** The subscription of the browser asking (matched by endpoint). */
  current: z.boolean(),
});
export type PushDevice = z.infer<typeof pushDeviceSchema>;
export const pushDeviceListSchema = z.object({ devices: z.array(pushDeviceSchema) });

// --- Channels and alerts --------------------------------------------------------------------

const ntfyServer = z
  .url({ protocol: /^https?$/, error: 'Indirizzo del server ntfy non valido.' })
  .max(300)
  .transform((value) => value.replace(/\/+$/, ''));
const ntfyTopic = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{1,64}$/, { error: 'Argomento non valido: lettere, numeri, - e _.' });

export const notificationSettingsSchema = z.object({
  ntfy: z.object({
    enabled: z.boolean(),
    serverUrl: z.string(),
    topic: z.string(),
    /** An access token is stored (it is never sent back). */
    hasToken: z.boolean(),
  }),
  alerts: z.object({
    /** Notify every successful login from a browser not seen before. */
    newDevice: z.boolean(),
    /** Notify when many failed logins slow every login down. */
    bruteForce: z.boolean(),
  }),
  /** Web Push subscriptions currently registered. */
  pushDevices: z.number().int(),
});
export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;

export const notificationSettingsUpdateSchema = z
  .object({
    ntfy: z.object({
      enabled: z.boolean(),
      serverUrl: z.union([ntfyServer, z.literal('')]),
      topic: z.union([ntfyTopic, z.literal('')]),
      /** undefined = keep the stored token, null = remove it, string = replace it. */
      token: z.string().trim().min(1).max(200).nullable().optional(),
    }),
    alerts: z.object({ newDevice: z.boolean(), bruteForce: z.boolean() }),
  })
  .superRefine((value, ctx) => {
    if (value.ntfy.enabled && value.ntfy.serverUrl === '') {
      ctx.addIssue({
        code: 'custom',
        path: ['ntfy', 'serverUrl'],
        message: 'Indica il server ntfy.',
      });
    }
    if (value.ntfy.enabled && value.ntfy.topic === '') {
      ctx.addIssue({ code: 'custom', path: ['ntfy', 'topic'], message: 'Indica l’argomento.' });
    }
  });
export type NotificationSettingsUpdate = z.input<typeof notificationSettingsUpdateSchema>;

/** Outcome of a test notification, per channel. */
export const notificationTestResultSchema = z.object({
  push: z.object({ sent: z.number().int(), failed: z.number().int() }),
  ntfy: z.enum(['sent', 'failed', 'disabled']),
  error: z.string().nullable(),
});
export type NotificationTestResult = z.infer<typeof notificationTestResultSchema>;

/** Payload delivered to the service worker by a push message. */
export const pushPayloadSchema = z.object({
  title: z.string(),
  body: z.string(),
  /** In-app path opened when the notification is clicked. */
  url: z.string(),
  /** Notifications with the same tag replace each other. */
  tag: z.string(),
});
export type PushPayload = z.infer<typeof pushPayloadSchema>;
