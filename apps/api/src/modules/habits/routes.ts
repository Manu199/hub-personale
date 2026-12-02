import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  habitDateParamsSchema,
  habitHistorySchema,
  habitInputSchema,
  habitListQuerySchema,
  habitListSchema,
  habitLogInputSchema,
  habitOrderSchema,
  habitSchema,
  habitUpdateSchema,
} from '@qg/shared';
import type { HabitService } from './service';

const ok = z.object({ ok: z.literal(true) });
const idParams = z.object({ id: z.coerce.number().int().positive() });

export const habitRoutes: FastifyPluginAsyncZod<{ habits: HabitService }> = async (
  app,
  { habits },
) => {
  app.get(
    '/',
    { schema: { querystring: habitListQuerySchema, response: { 200: habitListSchema } } },
    async (request) => ({ habits: habits.list(request.query.archived) }),
  );

  app.post(
    '/',
    { schema: { body: habitInputSchema, response: { 201: habitSchema } } },
    async (request, reply) => reply.code(201).send(habits.create(request.body)),
  );

  app.put(
    '/order',
    { schema: { body: habitOrderSchema, response: { 200: habitListSchema } } },
    async (request) => ({ habits: habits.reorder(request.body.ids) }),
  );

  app.get(
    '/:id',
    { schema: { params: idParams, response: { 200: habitSchema } } },
    async (request) => habits.get(request.params.id),
  );

  app.put(
    '/:id',
    { schema: { params: idParams, body: habitUpdateSchema, response: { 200: habitSchema } } },
    async (request) => habits.update(request.params.id, request.body),
  );

  app.delete('/:id', { schema: { params: idParams, response: { 200: ok } } }, async (request) => {
    habits.delete(request.params.id);
    return { ok: true as const };
  });

  app.get(
    '/:id/history',
    { schema: { params: idParams, response: { 200: habitHistorySchema } } },
    async (request) => habits.history(request.params.id),
  );

  app.put(
    '/:id/days/:date',
    {
      schema: {
        params: habitDateParamsSchema,
        body: habitLogInputSchema,
        response: { 200: habitSchema },
      },
    },
    async (request) => habits.setCount(request.params.id, request.params.date, request.body.count),
  );
};
