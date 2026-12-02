import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  cardContentSchema,
  cardInputSchema,
  cardListQuerySchema,
  cardListSchema,
  cardSchema,
  cardSuspendSchema,
  reviewAnswerResultSchema,
  reviewAnswerSchema,
  reviewQueueQuerySchema,
  reviewQueueSchema,
  reviewSettingsSchema,
  reviewStatsSchema,
  reviewUndoResultSchema,
} from '@qg/shared';
import type { ReviewService } from './service';

const ok = z.object({ ok: z.literal(true) });
const idParams = z.object({ id: z.coerce.number().int().positive() });

export const reviewRoutes: FastifyPluginAsyncZod<{ review: ReviewService }> = async (
  app,
  { review },
) => {
  app.get(
    '/queue',
    { schema: { querystring: reviewQueueQuerySchema, response: { 200: reviewQueueSchema } } },
    async (request) => review.queue(request.query.tag),
  );

  app.post(
    '/cards/:id/answer',
    {
      schema: {
        params: idParams,
        body: reviewAnswerSchema,
        response: { 200: reviewAnswerResultSchema },
      },
    },
    async (request) => ({
      card: review.answer(request.params.id, request.body.rating, request.body.durationMs),
    }),
  );

  app.post('/undo', { schema: { response: { 200: reviewUndoResultSchema } } }, async () => ({
    card: review.undo(),
  }));

  app.get('/stats', { schema: { response: { 200: reviewStatsSchema } } }, async () =>
    review.stats(),
  );

  app.get('/settings', { schema: { response: { 200: reviewSettingsSchema } } }, async () =>
    review.settings(),
  );

  app.put(
    '/settings',
    { schema: { body: reviewSettingsSchema, response: { 200: reviewSettingsSchema } } },
    async (request) => review.updateSettings(request.body),
  );

  app.get(
    '/cards',
    { schema: { querystring: cardListQuerySchema, response: { 200: cardListSchema } } },
    async (request) => ({ cards: review.list(request.query) }),
  );

  app.post(
    '/cards',
    { schema: { body: cardInputSchema, response: { 201: cardListSchema } } },
    async (request, reply) => {
      const { entryId, ...content } = request.body;
      return reply.code(201).send({ cards: review.create(entryId, content) });
    },
  );

  app.put(
    '/cards/:id',
    { schema: { params: idParams, body: cardContentSchema, response: { 200: cardListSchema } } },
    async (request) => ({ cards: review.update(request.params.id, request.body) }),
  );

  app.put(
    '/cards/:id/suspended',
    { schema: { params: idParams, body: cardSuspendSchema, response: { 200: cardSchema } } },
    async (request) => review.setSuspended(request.params.id, request.body.suspended),
  );

  app.delete(
    '/cards/:id',
    { schema: { params: idParams, response: { 200: ok } } },
    async (request) => {
      review.delete(request.params.id);
      return { ok: true as const };
    },
  );
};
