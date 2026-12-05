import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  workMonthIdSchema,
  workMonthSchema,
  workStatusSchema,
  workSummarySchema,
} from '@qg/shared';
import type { WorkService } from './service';

export const workRoutes: FastifyPluginAsyncZod<{ work: WorkService }> = async (app, { work }) => {
  app.get('/status', { schema: { response: { 200: workStatusSchema } } }, async () =>
    work.status(),
  );

  app.get('/summary', { schema: { response: { 200: workSummarySchema } } }, async () =>
    work.summary(),
  );

  app.get(
    '/months/:month',
    {
      schema: {
        params: z.object({ month: workMonthIdSchema }),
        querystring: z.object({ refresh: z.enum(['1']).optional() }),
        response: { 200: workMonthSchema },
      },
    },
    async (request) => work.month(request.params.month, request.query.refresh === '1'),
  );
};
