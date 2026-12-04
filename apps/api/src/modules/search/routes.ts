import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { searchQuerySchema, globalSearchResultsSchema } from '@qg/shared';
import { requireSession } from '../../plugins/auth-guard';
import type { SearchService } from './service';

export const searchRoutes: FastifyPluginAsyncZod<{ search: SearchService }> = async (
  app,
  { search },
) => {
  app.get(
    '/',
    { schema: { querystring: searchQuerySchema, response: { 200: globalSearchResultsSchema } } },
    async (request) => search.search(request.query.q, requireSession(request).id),
  );
};
