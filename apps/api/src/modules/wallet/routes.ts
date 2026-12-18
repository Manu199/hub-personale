import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  walletCategorySchema,
  walletMonthIdSchema,
  walletMonthSchema,
  walletOverviewSchema,
  walletStatusSchema,
  walletSummarySchema,
  walletSyncSettingsSchema,
} from '@qg/shared';
import type { WalletService } from './service';

const refreshQuery = z.object({ refresh: z.enum(['1']).optional() });

export const walletRoutes: FastifyPluginAsyncZod<{ wallet: WalletService }> = async (
  app,
  { wallet },
) => {
  app.get('/status', { schema: { response: { 200: walletStatusSchema } } }, async () =>
    wallet.status(),
  );

  app.get(
    '/overview',
    { schema: { querystring: refreshQuery, response: { 200: walletOverviewSchema } } },
    async (request) => wallet.overview(request.query.refresh === '1'),
  );

  app.get('/summary', { schema: { response: { 200: walletSummarySchema } } }, async () =>
    wallet.summary(),
  );

  app.get(
    '/months/:month',
    {
      schema: {
        params: z.object({ month: walletMonthIdSchema }),
        querystring: refreshQuery,
        response: { 200: walletMonthSchema },
      },
    },
    async (request) => wallet.month(request.params.month, request.query.refresh === '1'),
  );

  app.get(
    '/categories',
    { schema: { response: { 200: z.array(walletCategorySchema) } } },
    async () => wallet.categories(),
  );

  app.put(
    '/sync',
    { schema: { body: walletSyncSettingsSchema, response: { 200: walletStatusSchema } } },
    async (request) => {
      await wallet.saveSyncSettings(request.body);
      wallet.kick();
      return wallet.status();
    },
  );

  /** «Riprova»: expenses Wallet refused go back in the queue, and a round starts now. */
  app.post('/sync/retry', { schema: { response: { 200: walletStatusSchema } } }, async () => {
    wallet.retryFailed();
    await wallet.push();
    return wallet.status();
  });
};
