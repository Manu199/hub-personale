import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  notificationSettingsSchema,
  notificationSettingsUpdateSchema,
  notificationTestResultSchema,
  pushDeviceListSchema,
  pushSubscriptionInputSchema,
  pushUnsubscribeSchema,
  vapidKeySchema,
} from '@qg/shared';
import type { NotificationService } from './service';

const ok = z.object({ ok: z.literal(true) });

export const notificationRoutes: FastifyPluginAsyncZod<{
  notifications: NotificationService;
}> = async (app, { notifications }) => {
  app.get('/vapid-key', { schema: { response: { 200: vapidKeySchema } } }, async () => ({
    publicKey: notifications.publicKey(),
  }));

  app.post(
    '/subscriptions',
    { schema: { body: pushSubscriptionInputSchema, response: { 200: ok } } },
    async (request) => {
      notifications.subscribe(request.body, request.headers['user-agent'] ?? '');
      return { ok: true as const };
    },
  );

  /** Called by a browser turning notifications off (by endpoint: it knows only that). */
  app.post(
    '/subscriptions/remove',
    { schema: { body: pushUnsubscribeSchema, response: { 200: ok } } },
    async (request) => {
      notifications.unsubscribe(request.body.endpoint);
      return { ok: true as const };
    },
  );

  /** The asking browser passes its endpoint (if subscribed) to be marked as "this device". */
  app.get(
    '/devices',
    {
      schema: {
        querystring: z.object({ endpoint: z.string().max(2048).optional() }),
        response: { 200: pushDeviceListSchema },
      },
    },
    async (request) => ({ devices: notifications.devices(request.query.endpoint) }),
  );

  app.delete(
    '/devices/:id',
    {
      schema: {
        params: z.object({ id: z.coerce.number().int().positive() }),
        response: { 200: ok },
      },
    },
    async (request) => {
      notifications.removeDevice(request.params.id);
      return { ok: true as const };
    },
  );

  app.get('/settings', { schema: { response: { 200: notificationSettingsSchema } } }, async () =>
    notifications.settings(),
  );

  app.put(
    '/settings',
    {
      schema: {
        body: notificationSettingsUpdateSchema,
        response: { 200: notificationSettingsSchema },
      },
    },
    async (request) => notifications.updateSettings(request.body),
  );

  app.post(
    '/test',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: { response: { 200: notificationTestResultSchema } },
    },
    async () => notifications.test(),
  );
};
