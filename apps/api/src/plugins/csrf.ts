import type { FastifyInstance } from 'fastify';
import { CSRF_HEADER } from '@qg/shared';
import type { AppConfig } from '../config/env';
import { isApiRequest } from '../lib/request-path';
import { sendError } from './errors';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence in depth, on top of SameSite=Strict cookies, for every state-changing API call:
 * 1. the custom `x-qg-request` header must be present: a cross-site form or image cannot set
 *    it, and a cross-site fetch would need a CORS preflight, which this server never grants;
 * 2. when the browser sends an Origin, it must be ours.
 */
export function registerCsrfProtection(app: FastifyInstance, config: AppConfig) {
  const allowed = new Set(config.allowedOrigins);

  app.addHook('onRequest', async (request, reply) => {
    if (SAFE_METHODS.has(request.method) || !isApiRequest(request)) return;
    if (request.routeOptions.config.bearerAuth === true) return;

    if (request.headers[CSRF_HEADER] !== '1') {
      return sendError(reply, 403, 'CSRF_REJECTED');
    }
    const origin = request.headers.origin;
    if (origin !== undefined && !allowed.has(origin)) {
      request.log.warn({ origin }, 'request from a foreign origin rejected');
      return sendError(
        reply,
        403,
        'CSRF_REJECTED',
        `Richiesta rifiutata: apri il sito dal suo indirizzo, ${config.publicOrigin}`,
      );
    }
  });
}
