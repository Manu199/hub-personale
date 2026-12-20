import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  captureInputSchema,
  captureResultSchema,
  homeSchema,
  homeWeatherSchema,
  homeWidgetsSchema,
  userNameSchema,
  weatherCitiesSchema,
  weatherCitySchema,
  weatherDetailsSchema,
  weatherPlacesSchema,
  weatherSchema,
} from '@qg/shared';
import { requireSession } from '../../plugins/auth-guard';
import type { HomeService } from './service';
import type { WeatherPlaceService } from './weather-places';

const placeQuery = z.object({ citta: z.string().max(20).optional() });
const placeParams = z.object({ id: z.string().max(20) });

export const homeRoutes: FastifyPluginAsyncZod<{
  home: HomeService;
  weather: WeatherPlaceService;
}> = async (app, { home, weather }) => {
  app.get('/', { schema: { response: { 200: homeSchema } } }, async (request) =>
    home.home(requireSession(request).id),
  );

  app.get('/weather', { schema: { response: { 200: weatherSchema } } }, async () =>
    weather.current(),
  );
  app.get(
    '/weather/details',
    { schema: { querystring: placeQuery, response: { 200: weatherDetailsSchema } } },
    async (request) => weather.details(request.query.citta),
  );
  app.get('/weather/home', { schema: { response: { 200: homeWeatherSchema } } }, async () =>
    weather.home(),
  );
  app.get('/weather/places', { schema: { response: { 200: weatherPlacesSchema } } }, async () =>
    weather.places(),
  );
  app.get(
    '/weather/search',
    {
      schema: {
        querystring: z.object({ q: z.string().trim().min(2).max(100) }),
        response: { 200: weatherCitiesSchema },
      },
    },
    async (request) => ({ cities: await weather.search(request.query.q) }),
  );
  app.post(
    '/weather/places',
    { schema: { body: weatherCitySchema, response: { 201: weatherPlacesSchema } } },
    async (request, reply) => reply.code(201).send(weather.add(request.body)),
  );
  app.patch(
    '/weather/places/:id',
    {
      schema: {
        params: placeParams,
        body: z.object({ onHome: z.boolean() }),
        response: { 200: weatherPlacesSchema },
      },
    },
    async (request) => weather.setOnHome(request.params.id, request.body.onHome),
  );
  app.delete(
    '/weather/places/:id',
    { schema: { params: placeParams, response: { 200: weatherPlacesSchema } } },
    async (request) => weather.remove(request.params.id),
  );

  app.get('/widgets', { schema: { response: { 200: homeWidgetsSchema } } }, async () => ({
    widgets: home.widgets(),
  }));

  app.put(
    '/widgets',
    { schema: { body: homeWidgetsSchema, response: { 200: homeWidgetsSchema } } },
    async (request) => ({ widgets: home.setWidgets(request.body.widgets) }),
  );

  app.put(
    '/name',
    { schema: { body: userNameSchema, response: { 200: userNameSchema } } },
    async (request) => ({ name: home.setUserName(request.body.name) }),
  );

  app.post(
    '/capture',
    { schema: { body: captureInputSchema, response: { 201: captureResultSchema } } },
    async (request, reply) =>
      reply.code(201).send(await home.capture(request.body.text, requireSession(request).id)),
  );
};
