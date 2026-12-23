import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  curiositiesSchema,
  curiosityHomeChoiceSchema,
  curiositySettingsSchema,
  homeCuriositiesSchema,
} from '@qg/shared';
import type { CuriosityService } from './service';

export const curiosityRoutes: FastifyPluginAsyncZod<{ curiosities: CuriosityService }> = async (
  app,
  { curiosities },
) => {
  app.get(
    '/',
    {
      schema: {
        querystring: z.object({ data: z.iso.date().optional() }),
        response: { 200: curiositiesSchema },
      },
    },
    async (request) => curiosities.day(request.query.data),
  );

  app.put(
    '/settings',
    { schema: { body: curiositySettingsSchema, response: { 200: curiositySettingsSchema } } },
    async (request) => curiosities.setSettings(request.body),
  );

  app.get('/home', { schema: { response: { 200: homeCuriositiesSchema } } }, async () =>
    curiosities.home(),
  );

  app.put(
    '/home',
    { schema: { body: curiosityHomeChoiceSchema, response: { 200: homeCuriositiesSchema } } },
    async (request) => curiosities.setHome(request.body),
  );
};
