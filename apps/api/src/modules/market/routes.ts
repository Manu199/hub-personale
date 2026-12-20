import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  HISTORY_RANGES,
  alertInputSchema,
  alertListSchema,
  alertSchema,
  historySchema,
  marketStatusSchema,
  newsListSchema,
  patternScanSchema,
  portfolioSchema,
  positionInputSchema,
  quoteSchema,
  searchResultsSchema,
  symbolPatternsSchema,
  sparklinesSchema,
  symbolSchema,
  watchlistAddSchema,
  watchlistOrderSchema,
  watchlistSchema,
  type Quote,
} from '@qg/shared';
import { AppError } from '../../lib/errors';
import type { AlertService } from './alerts';
import type { PortfolioService } from './portfolio';
import type { MarketService } from './service';

const ok = z.object({ ok: z.literal(true) });
const symbolParams = z.object({ symbol: symbolSchema });
const idParams = z.object({ id: z.coerce.number().int().positive() });

export const marketRoutes: FastifyPluginAsyncZod<{
  market: MarketService;
  portfolio: PortfolioService;
  alerts: AlertService;
}> = async (app, { market, portfolio, alerts }) => {
  app.get('/status', { schema: { response: { 200: marketStatusSchema } } }, async () =>
    market.status(),
  );

  app.get(
    '/search',
    {
      schema: {
        querystring: z.object({ q: z.string().trim().min(1).max(60) }),
        response: { 200: searchResultsSchema },
      },
    },
    async (request) => ({ results: await market.search(request.query.q) }),
  );

  // --- Watchlist ----------------------------------------------------------------------------

  app.get('/watchlist', { schema: { response: { 200: watchlistSchema } } }, async () => ({
    items: market.watchlist(),
  }));

  app.post(
    '/watchlist',
    { schema: { body: watchlistAddSchema, response: { 201: watchlistSchema } } },
    async (request, reply) =>
      reply.code(201).send({ items: await market.addToWatchlist(request.body.symbol) }),
  );

  app.delete(
    '/watchlist/:symbol',
    { schema: { params: symbolParams, response: { 200: watchlistSchema } } },
    async (request) => ({ items: market.removeFromWatchlist(request.params.symbol) }),
  );

  app.put(
    '/watchlist-order',
    { schema: { body: watchlistOrderSchema, response: { 200: watchlistSchema } } },
    async (request) => ({ items: market.reorderWatchlist(request.body.symbols) }),
  );

  app.get(
    '/sparklines',
    {
      schema: {
        querystring: z.object({ symbols: z.string().max(2000) }),
        response: { 200: sparklinesSchema },
      },
    },
    async (request) => {
      const symbols = request.query.symbols
        .split(',')
        .map((symbol) => symbol.trim().toUpperCase())
        .filter((symbol) => symbolSchema.safeParse(symbol).success)
        .slice(0, 60);
      return { sparklines: await market.sparklines(symbols) };
    },
  );

  // --- One symbol ---------------------------------------------------------------------------

  app.get(
    '/quotes/:symbol',
    { schema: { params: symbolParams, response: { 200: quoteSchema } } },
    async (request) => {
      const { symbol } = request.params;
      let quote: Quote | null = market.quote(symbol);
      if (!quote) {
        await market.describe(symbol);
        quote = market.quote(symbol);
      }
      if (!quote) throw new AppError(404, 'NOT_FOUND', `Simbolo «${symbol}» non trovato.`);
      return quote;
    },
  );

  app.get(
    '/history/:symbol',
    {
      schema: {
        params: symbolParams,
        querystring: z.object({ range: z.enum(HISTORY_RANGES).default('1mo') }),
        response: { 200: historySchema },
      },
    },
    async (request) => market.history(request.params.symbol, request.query.range),
  );

  app.get(
    '/news/:symbol',
    { schema: { params: symbolParams, response: { 200: newsListSchema } } },
    async (request) => ({ news: await market.news(request.params.symbol) }),
  );

  app.get(
    '/patterns/:symbol',
    { schema: { params: symbolParams, response: { 200: symbolPatternsSchema } } },
    async (request) => market.patterns(request.params.symbol),
  );

  app.get('/patterns', { schema: { response: { 200: patternScanSchema } } }, async () =>
    market.scanWatchlist(),
  );

  // --- Portfolio ----------------------------------------------------------------------------

  app.get('/portfolio', { schema: { response: { 200: portfolioSchema } } }, async () =>
    portfolio.portfolio(),
  );

  app.post(
    '/positions',
    { schema: { body: positionInputSchema, response: { 201: portfolioSchema } } },
    async (request, reply) => reply.code(201).send(await portfolio.create(request.body)),
  );

  app.put(
    '/positions/:id',
    { schema: { params: idParams, body: positionInputSchema, response: { 200: portfolioSchema } } },
    async (request) => portfolio.update(request.params.id, request.body),
  );

  app.delete(
    '/positions/:id',
    { schema: { params: idParams, response: { 200: portfolioSchema } } },
    async (request) => portfolio.remove(request.params.id),
  );

  // --- Alerts -------------------------------------------------------------------------------

  app.get(
    '/alerts',
    {
      schema: {
        querystring: z.object({ symbol: symbolSchema.optional() }),
        response: { 200: alertListSchema },
      },
    },
    async (request) => ({ alerts: alerts.list(request.query.symbol) }),
  );

  app.post(
    '/alerts',
    { schema: { body: alertInputSchema, response: { 201: alertSchema } } },
    async (request, reply) => reply.code(201).send(await alerts.create(request.body)),
  );

  app.put(
    '/alerts/:id/active',
    {
      schema: {
        params: idParams,
        body: z.object({ active: z.boolean() }),
        response: { 200: alertSchema },
      },
    },
    async (request) => alerts.setActive(request.params.id, request.body.active),
  );

  app.delete(
    '/alerts/:id',
    { schema: { params: idParams, response: { 200: ok } } },
    async (request) => {
      alerts.remove(request.params.id);
      return { ok: true as const };
    },
  );
};
