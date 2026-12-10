import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  schoolEventListSchema,
  schoolEventQuerySchema,
  schoolEventSchema,
  schoolSyncStateSchema,
} from '@qg/shared';
import type { SchoolService } from './service';

/** `/api/school/*`: the register's events, read-only, and the sync. */
export const schoolRoutes: FastifyPluginAsyncZod<{ school: SchoolService }> = async (
  app,
  { school },
) => {
  app.get('/status', { schema: { response: { 200: schoolSyncStateSchema } } }, async () =>
    school.state(),
  );

  app.get(
    '/events',
    { schema: { querystring: schoolEventQuerySchema, response: { 200: schoolEventListSchema } } },
    async (request) => ({
      events: school.events(
        request.query.from,
        request.query.to,
        request.query.includeRemoved === '1',
      ),
    }),
  );

  app.get(
    '/events/:id',
    {
      schema: {
        params: z.object({ id: z.coerce.number().int().positive() }),
        response: { 200: schoolEventSchema },
      },
    },
    async (request) => school.event(request.params.id),
  );

  /** «Sincronizza adesso»: answers with the state after the sync (502 if the register fails). */
  app.post(
    '/sync',
    {
      config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
      schema: { response: { 200: schoolSyncStateSchema } },
    },
    async () => {
      await school.sync();
      return school.state();
    },
  );
};
