import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AppConfig } from '../config/env';
import type { SessionRow } from '../modules/auth/repo';
import { clearCookieOptions, cookieNames, sessionCookieOptions } from '../modules/auth/cookies';
import type { AuthService, ClientContext } from '../modules/auth/service';
import { isApiRequest } from '../lib/request-path';
import { sendError } from './errors';

declare module 'fastify' {
  interface FastifyRequest {
    /** The logged-in session, or null. Always set on /api routes. */
    session: SessionRow | null;
  }
  interface FastifyContextConfig {
    /** Route reachable without a session (login, health). Everything else requires one. */
    public?: boolean;
    /**
     * Authenticated by a personal token in the Authorization header, never by cookies: the
     * CSRF check does not apply (a cross-site page cannot know the token).
     */
    bearerAuth?: boolean;
  }
}

export function clientContext(request: FastifyRequest): ClientContext {
  return { ip: request.ip, userAgent: request.headers['user-agent'] ?? '' };
}

/** Returns the session of a request that passed the guard (routes without `public`). */
export function requireSession(request: FastifyRequest): SessionRow {
  if (!request.session) throw new Error('requireSession called on a public route');
  return request.session;
}

/**
 * Default deny: every /api route needs a valid session unless it is explicitly marked
 * `config: { public: true }`. Unknown /api paths answer 401 too, so they reveal nothing.
 */
export function registerAuthGuard(app: FastifyInstance, config: AppConfig, auth: AuthService) {
  const names = cookieNames(config);
  app.decorateRequest('session', null);

  app.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    if (!isApiRequest(request)) return;

    const token = request.cookies[names.session];
    if (token) {
      const result = auth.authenticate(token, clientContext(request));
      if (result) {
        request.session = result.session;
        if (result.refreshed && result.session.remember) {
          // Slide the persistent cookie together with the server-side expiry.
          void reply.setCookie(
            names.session,
            token,
            sessionCookieOptions(config, true, auth.sessionTtlMs(true)),
          );
        }
      } else {
        // Expired or revoked: drop the stale cookie.
        void reply.clearCookie(names.session, clearCookieOptions(config));
      }
    }

    if (request.session === null && request.routeOptions.config.public !== true) {
      return sendError(reply, 401, 'UNAUTHORIZED');
    }
  });
}
