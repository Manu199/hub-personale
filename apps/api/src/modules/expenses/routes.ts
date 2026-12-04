import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  expenseInputSchema,
  expenseMonthQuerySchema,
  expenseMonthSchema,
  expenseSchema,
} from '@qg/shared';
import type { ExpenseService } from './service';

const ok = z.object({ ok: z.literal(true) });
const idParams = z.object({ id: z.coerce.number().int().positive() });

export const expenseRoutes: FastifyPluginAsyncZod<{ expenses: ExpenseService }> = async (
  app,
  { expenses },
) => {
  app.get(
    '/',
    { schema: { querystring: expenseMonthQuerySchema, response: { 200: expenseMonthSchema } } },
    async (request) => expenses.month(request.query.month),
  );

  app.post(
    '/',
    { schema: { body: expenseInputSchema, response: { 201: expenseSchema } } },
    async (request, reply) => reply.code(201).send(expenses.create(request.body)),
  );

  app.put(
    '/:id',
    { schema: { params: idParams, body: expenseInputSchema, response: { 200: expenseSchema } } },
    async (request) => expenses.update(request.params.id, request.body),
  );

  app.delete('/:id', { schema: { params: idParams, response: { 200: ok } } }, async (request) => {
    expenses.delete(request.params.id);
    return { ok: true as const };
  });
};
