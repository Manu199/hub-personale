import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  homelabSchema,
  proxmoxStatusSchema,
  serviceInputSchema,
  serviceOrderSchema,
  serviceSchema,
} from '@qg/shared';
import type { ProxmoxClient } from '../../integrations/proxmox/client';
import type { ServiceMonitor } from './monitor';

const ok = z.object({ ok: z.literal(true) });
const idParams = z.object({ id: z.coerce.number().int().positive() });
const serviceListSchema = z.object({ services: z.array(serviceSchema) });

export const homelabRoutes: FastifyPluginAsyncZod<{
  monitor: ServiceMonitor;
  proxmox: ProxmoxClient;
}> = async (app, { monitor, proxmox }) => {
  app.get('/', { schema: { response: { 200: homelabSchema } } }, async () => ({
    services: monitor.list(),
    proxmox: await proxmox.status(),
  }));

  app.get('/proxmox', { schema: { response: { 200: proxmoxStatusSchema } } }, async () =>
    proxmox.status(),
  );

  app.post(
    '/services',
    { schema: { body: serviceInputSchema, response: { 201: serviceSchema } } },
    async (request, reply) => reply.code(201).send(await monitor.create(request.body)),
  );

  app.put(
    '/services/order',
    { schema: { body: serviceOrderSchema, response: { 200: serviceListSchema } } },
    async (request) => ({ services: monitor.reorder(request.body.ids) }),
  );

  app.put(
    '/services/:id',
    { schema: { params: idParams, body: serviceInputSchema, response: { 200: serviceSchema } } },
    async (request) => monitor.update(request.params.id, request.body),
  );

  app.post(
    '/services/:id/check',
    { schema: { params: idParams, response: { 200: serviceSchema } } },
    async (request) => monitor.checkNow(request.params.id),
  );

  app.delete(
    '/services/:id',
    { schema: { params: idParams, response: { 200: ok } } },
    async (request) => {
      monitor.delete(request.params.id);
      return { ok: true as const };
    },
  );
};
