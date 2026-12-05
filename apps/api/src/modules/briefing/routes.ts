import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  briefingPreviewSchema,
  briefingSettingsSchema,
  briefingStateSchema,
  briefingTestResultSchema,
} from '@qg/shared';
import type { BriefingService } from './service';

export const briefingRoutes: FastifyPluginAsyncZod<{ briefing: BriefingService }> = async (
  app,
  { briefing },
) => {
  app.get('/', { schema: { response: { 200: briefingStateSchema } } }, async () =>
    briefing.state(),
  );

  app.put(
    '/',
    { schema: { body: briefingSettingsSchema, response: { 200: briefingStateSchema } } },
    async (request) => briefing.update(request.body),
  );

  app.get('/preview', { schema: { response: { 200: briefingPreviewSchema } } }, async () =>
    briefing.preview(),
  );

  app.post('/test', { schema: { response: { 200: briefingTestResultSchema } } }, async () =>
    briefing.test(),
  );
};
