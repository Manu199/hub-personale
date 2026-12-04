import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  captureInputSchema,
  captureResultSchema,
  captureTokenInputSchema,
  captureTokenListSchema,
  createdCaptureTokenSchema,
} from '@qg/shared';
import { AppError } from '../../lib/errors';
import type { HomeService } from '../home/service';
import type { CaptureTokenService } from './tokens';

const ok = z.object({ ok: z.literal(true) });
const idParams = z.object({ id: z.coerce.number().int().positive() });

/**
 * POST /api/capture: the quick-capture line from outside the browser, authenticated by a
 * personal token in `Authorization: Bearer qgc_…` (never by the session cookie, so CSRF does
 * not apply). The token management routes below need the normal login.
 */
export const captureRoutes: FastifyPluginAsyncZod<{
  tokens: CaptureTokenService;
  home: HomeService;
}> = async (app, { tokens, home }) => {
  app.post(
    '/',
    {
      config: {
        public: true,
        bearerAuth: true,
        rateLimit: { max: 30, timeWindow: '1 minute' },
      },
      schema: { body: captureInputSchema, response: { 201: captureResultSchema } },
    },
    async (request, reply) => {
      const header = request.headers.authorization ?? '';
      const match = /^Bearer\s+(\S+)$/i.exec(header);
      const token = match?.[1] ? tokens.authenticate(match[1], request.ip) : null;
      if (!token) {
        throw new AppError(
          401,
          'UNAUTHORIZED',
          'Token mancante o non valido: crealo in Impostazioni → Cattura esterna.',
        );
      }
      request.log.info({ token: token.id }, 'capture through a personal token');
      return reply.code(201).send(await home.capture(request.body.text, ''));
    },
  );

  app.get('/tokens', { schema: { response: { 200: captureTokenListSchema } } }, async () => ({
    tokens: tokens.list(),
  }));

  app.post(
    '/tokens',
    { schema: { body: captureTokenInputSchema, response: { 201: createdCaptureTokenSchema } } },
    async (request, reply) => reply.code(201).send(tokens.create(request.body.name)),
  );

  app.delete(
    '/tokens/:id',
    { schema: { params: idParams, response: { 200: ok } } },
    async (request) => {
      tokens.revoke(request.params.id);
      return { ok: true as const };
    },
  );
};
