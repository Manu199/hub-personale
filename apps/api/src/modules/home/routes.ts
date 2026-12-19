import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  captureInputSchema,
  captureResultSchema,
  homeSchema,
  homeWidgetsSchema,
  weatherDetailsSchema,
  weatherSchema,
} from '@qg/shared';
import type { WeatherClient } from '../../integrations/weather/open-meteo';
import { requireSession } from '../../plugins/auth-guard';
import type { HomeService } from './service';

export const homeRoutes: FastifyPluginAsyncZod<{
  home: HomeService;
  weather: WeatherClient;
}> = async (app, { home, weather }) => {
  app.get('/', { schema: { response: { 200: homeSchema } } }, async (request) =>
    home.home(requireSession(request).id),
  );

  app.get('/weather', { schema: { response: { 200: weatherSchema } } }, async () =>
    weather.current(),
  );
  app.get('/weather/details', { schema: { response: { 200: weatherDetailsSchema } } }, async () =>
    weather.details(),
  );

  app.get('/widgets', { schema: { response: { 200: homeWidgetsSchema } } }, async () => ({
    widgets: home.widgets(),
  }));

  app.put(
    '/widgets',
    { schema: { body: homeWidgetsSchema, response: { 200: homeWidgetsSchema } } },
    async (request) => ({ widgets: home.setWidgets(request.body.widgets) }),
  );

  app.post(
    '/capture',
    { schema: { body: captureInputSchema, response: { 201: captureResultSchema } } },
    async (request, reply) =>
      reply.code(201).send(await home.capture(request.body.text, requireSession(request).id)),
  );
};
