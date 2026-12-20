import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  changePasswordRequestSchema,
  loginLogPageSchema,
  loginLogQuerySchema,
  loginRequestSchema,
  loginResponseSchema,
  recoveryCodesResponseSchema,
  secondFactorRequestSchema,
  securityPreferencesSchema,
  securityStatusSchema,
  sessionListSchema,
  sessionStateSchema,
  setupRequestSchema,
  totpConfirmRequestSchema,
  totpEnableRequestSchema,
  totpSetupRequestSchema,
  totpSetupResponseSchema,
  type LoginResponse,
} from '@qg/shared';
import type { AppConfig } from '../../config/env';
import { clientContext, requireSession } from '../../plugins/auth-guard';
import {
  challengeCookieOptions,
  clearCookieOptions,
  cookieNames,
  deviceCookieOptions,
  sessionCookieOptions,
} from './cookies';
import { DEVICE_COOKIE_MAX_AGE_S, type SecurityAlerts } from '../notifications/security-alerts';
import type { AuthService, LoginResult } from './service';

export interface AuthRoutesOptions {
  config: AppConfig;
  auth: AuthService;
  alerts: SecurityAlerts;
}

const okSchema = z.object({ ok: z.literal(true) });
const revokedSchema = z.object({ revoked: z.number().int().nonnegative() });

/** Credentials routes are the brute-force target: tighter limit than the global one. */
const credentialRateLimit = { rateLimit: { max: 20, timeWindow: '1 minute' } };

export const authRoutes: FastifyPluginAsyncZod<AuthRoutesOptions> = async (
  app,
  { config, auth, alerts },
) => {
  const names = cookieNames(config);

  /** Turns a login result into cookies + the JSON body the login page expects. */
  function respondToLogin(
    request: FastifyRequest,
    reply: FastifyReply,
    result: LoginResult,
  ): LoginResponse {
    if (result.kind === 'challenge') {
      void reply.setCookie(names.challenge, result.token, challengeCookieOptions(config));
      return { status: 'totp_required' };
    }
    void reply.clearCookie(names.challenge, clearCookieOptions(config));
    const client = clientContext(request);
    const device = alerts.recognizeDevice(request.cookies[names.device], client);
    void reply.setCookie(
      names.device,
      device.deviceId,
      deviceCookieOptions(config, DEVICE_COOKIE_MAX_AGE_S),
    );
    if (device.isNew) alerts.newDeviceLogin(client);
    void reply.setCookie(
      names.session,
      result.token,
      sessionCookieOptions(
        config,
        result.session.remember,
        auth.sessionTtlMs(result.session.remember),
      ),
    );
    return { status: 'authenticated' };
  }

  // --- Login / logout -----------------------------------------------------------------------

  app.post(
    '/login',
    {
      config: { public: true, ...credentialRateLimit },
      schema: { body: loginRequestSchema, response: { 200: loginResponseSchema } },
    },
    async (request, reply) => {
      const result = await auth.login(
        request.body.password,
        request.body.remember,
        clientContext(request),
      );
      return respondToLogin(request, reply, result);
    },
  );

  app.post(
    '/setup',
    {
      config: { public: true, ...credentialRateLimit },
      schema: { body: setupRequestSchema, response: { 200: loginResponseSchema } },
    },
    async (request, reply) =>
      respondToLogin(
        request,
        reply,
        await auth.completeSetup(request.body, clientContext(request)),
      ),
  );

  app.post(
    '/second-factor',
    {
      config: { public: true, ...credentialRateLimit },
      schema: { body: secondFactorRequestSchema, response: { 200: loginResponseSchema } },
    },
    async (request, reply) => {
      const result = await auth.verifySecondFactor(
        request.cookies[names.challenge],
        request.body,
        clientContext(request),
      );
      return respondToLogin(request, reply, result);
    },
  );

  app.post('/logout', { schema: { response: { 200: okSchema } } }, async (request, reply) => {
    auth.revokeSession(requireSession(request).id);
    void reply.clearCookie(names.session, clearCookieOptions(config));
    return { ok: true as const };
  });

  app.post(
    '/logout-all',
    { schema: { response: { 200: revokedSchema } } },
    async (_request, reply) => {
      const revoked = auth.revokeAllSessions();
      void reply.clearCookie(names.session, clearCookieOptions(config));
      return { revoked };
    },
  );

  // --- Session state ------------------------------------------------------------------------

  /** Public on purpose: the app asks it at startup to decide between login page and shell. */
  app.get(
    '/session',
    { config: { public: true }, schema: { response: { 200: sessionStateSchema } } },
    async (request) => {
      const session = request.session;
      if (!session) {
        return {
          authenticated: false as const,
          ...(auth.setupRequired() ? { setupRequired: true } : {}),
        };
      }
      return {
        authenticated: true as const,
        sessionId: session.id,
        remember: session.remember,
        expiresAt: session.expiresAt.toISOString(),
        totpEnabled: auth.securityStatus().totpEnabled,
      };
    },
  );

  app.get('/sessions', { schema: { response: { 200: sessionListSchema } } }, async (request) => ({
    sessions: auth.listSessions(requireSession(request).id),
  }));

  app.delete(
    '/sessions/:id',
    {
      schema: {
        params: z.object({ id: z.string().regex(/^[0-9a-f]{64}$/) }),
        response: { 200: okSchema },
      },
    },
    async (request, reply) => {
      auth.revokeSession(request.params.id);
      if (request.params.id === requireSession(request).id) {
        void reply.clearCookie(names.session, clearCookieOptions(config));
      }
      return { ok: true as const };
    },
  );

  app.post(
    '/sessions/revoke-others',
    { schema: { response: { 200: revokedSchema } } },
    async (request) => ({ revoked: auth.revokeAllSessions(requireSession(request).id) }),
  );

  // --- Security settings --------------------------------------------------------------------

  app.get('/security', { schema: { response: { 200: securityStatusSchema } } }, async () =>
    auth.securityStatus(),
  );

  app.put(
    '/security/preferences',
    { schema: { body: securityPreferencesSchema, response: { 200: securityStatusSchema } } },
    async (request) => {
      auth.setPreferences(request.body);
      return auth.securityStatus();
    },
  );

  app.post(
    '/password',
    {
      config: credentialRateLimit,
      schema: { body: changePasswordRequestSchema, response: { 200: okSchema } },
    },
    async (request) => {
      await auth.changePassword(requireSession(request).id, request.body, clientContext(request));
      return { ok: true as const };
    },
  );

  app.post(
    '/totp/setup',
    {
      config: credentialRateLimit,
      schema: { body: totpSetupRequestSchema, response: { 200: totpSetupResponseSchema } },
    },
    async (request) =>
      auth.beginTotpSetup(
        requireSession(request).id,
        request.body.currentPassword,
        clientContext(request),
      ),
  );

  app.post(
    '/totp/enable',
    {
      config: credentialRateLimit,
      schema: { body: totpEnableRequestSchema, response: { 200: recoveryCodesResponseSchema } },
    },
    async (request) => ({ codes: auth.enableTotp(requireSession(request).id, request.body.code) }),
  );

  app.post(
    '/totp/disable',
    {
      config: credentialRateLimit,
      schema: { body: totpConfirmRequestSchema, response: { 200: okSchema } },
    },
    async (request) => {
      await auth.disableTotp(request.body, clientContext(request));
      return { ok: true as const };
    },
  );

  app.post(
    '/recovery-codes',
    {
      config: credentialRateLimit,
      schema: { body: totpConfirmRequestSchema, response: { 200: recoveryCodesResponseSchema } },
    },
    async (request) => ({
      codes: await auth.regenerateRecoveryCodes(request.body, clientContext(request)),
    }),
  );

  app.get(
    '/login-log',
    { schema: { querystring: loginLogQuerySchema, response: { 200: loginLogPageSchema } } },
    async (request) => auth.loginLog(request.query),
  );
};
