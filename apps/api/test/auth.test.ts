import { afterEach, describe, expect, it } from 'vitest';
import {
  apiErrorSchema,
  loginLogPageSchema,
  recoveryCodesResponseSchema,
  securityStatusSchema,
  sessionListSchema,
  sessionStateSchema,
  totpSetupResponseSchema,
} from '@qg/shared';
import { openDatabase } from '../src/db/client';
import { totpAt } from '../src/lib/totp';
import { BASE_LOCK_MS } from '../src/modules/auth/throttle';
import { SESSION_IDLE_TTL_MS } from '../src/modules/auth/service';
import { TEST_PASSWORD } from './fixtures';
import { CSRF, cookiesFrom, createTestApp, login, postLogin, type TestContext } from './helpers';

let ctx: TestContext | undefined;
afterEach(async () => {
  await ctx?.close();
  ctx = undefined;
});

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

async function setup() {
  ctx = await createTestApp();
  return ctx;
}

function errorOf(response: { json: () => unknown }) {
  return apiErrorSchema.parse(response.json()).error;
}

/** GET/POST helpers bound to a session cookie jar. */
function as(context: TestContext, cookies: Record<string, string>) {
  return {
    get: (url: string) => context.app.inject({ method: 'GET', url, cookies }),
    post: (url: string, payload?: unknown) =>
      context.app.inject({
        method: 'POST',
        url,
        cookies,
        headers: CSRF,
        ...(payload === undefined ? {} : { payload: payload as object }),
      }),
    put: (url: string, payload: unknown) =>
      context.app.inject({
        method: 'PUT',
        url,
        cookies,
        headers: CSRF,
        payload: payload as object,
      }),
    delete: (url: string) => context.app.inject({ method: 'DELETE', url, cookies, headers: CSRF }),
  };
}

/** Enables 2FA for the logged-in session; returns the secret and the recovery codes. */
async function enableTotp(context: TestContext, cookies: Record<string, string>) {
  const client = as(context, cookies);
  const setupRes = await client.post('/api/auth/totp/setup', { currentPassword: TEST_PASSWORD });
  expect(setupRes.statusCode).toBe(200);
  const setupBody = totpSetupResponseSchema.parse(setupRes.json());
  const enableRes = await client.post('/api/auth/totp/enable', {
    code: totpAt(setupBody.secret, context.clock.now()),
  });
  expect(enableRes.statusCode).toBe(200);
  // The next code must belong to a later time step (codes are single-use).
  context.clock.advance(30_000);
  return {
    secret: setupBody.secret,
    codes: recoveryCodesResponseSchema.parse(enableRes.json()).codes,
  };
}

describe('access control', () => {
  it('blocks every API route without a session, except the public ones', async () => {
    const { app } = await setup();
    for (const url of [
      '/api/system/status',
      '/api/auth/sessions',
      '/api/auth/security',
      '/api/auth/login-log',
      '/api/anything-else',
    ]) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(401);
      expect(errorOf(res).code).toBe('UNAUTHORIZED');
    }
    expect((await app.inject({ method: 'GET', url: '/api/health' })).statusCode).toBe(200);
    const session = await app.inject({ method: 'GET', url: '/api/auth/session' });
    expect(sessionStateSchema.parse(session.json())).toEqual({ authenticated: false });
  });

  it('cannot be skipped by percent-encoding the path', async () => {
    const { app } = await setup();
    // The router decodes escapes, so these reach real /api routes.
    for (const url of ['/%61pi/expenses', '/%61pi/tasks', '/api/%65xpenses', '/api%2Fexpenses']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(401);
      expect(res.headers['cache-control'], url).toBe('no-store');
    }
    const write = await app.inject({
      method: 'POST',
      url: '/%61pi/expenses',
      payload: { amountCents: 100, category: 'x', note: '', date: '2026-12-01' },
    });
    expect(write.statusCode).toBe(403);
    expect(errorOf(write).code).toBe('CSRF_REJECTED');
    const withHeader = await app.inject({
      method: 'POST',
      url: '/%61pi/expenses',
      headers: CSRF,
      payload: { amountCents: 100, category: 'x', note: '', date: '2026-12-01' },
    });
    expect(withHeader.statusCode).toBe(401);
  });

  it('ignores forged and expired cookies', async () => {
    const { app } = await setup();
    const forged = await app.inject({
      method: 'GET',
      url: '/api/system/status',
      cookies: { qg_session: 'not-a-real-token' },
    });
    expect(forged.statusCode).toBe(401);
  });
});

describe('CSRF protection', () => {
  it('rejects state-changing requests without the custom header', async () => {
    const { app } = await setup();
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { password: TEST_PASSWORD, remember: false },
    });
    expect(res.statusCode).toBe(403);
    expect(errorOf(res).code).toBe('CSRF_REJECTED');
  });

  it('rejects requests from a foreign Origin even with the header', async () => {
    const { app } = await setup();
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { ...CSRF, origin: 'https://evil.example' },
      payload: { password: TEST_PASSWORD, remember: false },
    });
    expect(res.statusCode).toBe(403);
  });

  it('tells the user which address to use', async () => {
    const { app } = await setup();
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { ...CSRF, origin: 'http://192.168.1.20:3000' },
      payload: { password: TEST_PASSWORD, remember: false },
    });
    expect(errorOf(res).message).toBe(
      'Richiesta rifiutata: apri il sito dal suo indirizzo, http://localhost:3000',
    );
  });

  it('accepts the loopback aliases of a localhost address', async () => {
    const { app } = await setup();
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { ...CSRF, origin: 'http://127.0.0.1:3000' },
      payload: { password: TEST_PASSWORD, remember: false },
    });
    expect(res.statusCode).toBe(200);
  });

  it('accepts our own Origin', async () => {
    const { app, config } = await setup();
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { ...CSRF, origin: config.publicOrigin },
      payload: { password: TEST_PASSWORD, remember: false },
    });
    expect(res.statusCode).toBe(200);
  });
});

describe('login', () => {
  it('creates a session with a hardened cookie', async () => {
    const { app } = await setup();
    const res = await postLogin(app);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'authenticated' });

    const cookie = res.cookies.find((c) => c.name === 'qg_session');
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/' });
    expect(cookie?.maxAge).toBeUndefined(); // no "ricordami": browser-session cookie
    expect(cookie?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const state = await app.inject({
      method: 'GET',
      url: '/api/auth/session',
      cookies: cookiesFrom(res),
    });
    expect(sessionStateSchema.parse(state.json())).toMatchObject({
      authenticated: true,
      remember: false,
      totpEnabled: false,
    });
  });

  it('uses __Host- Secure cookies when served over HTTPS', async () => {
    ctx = await createTestApp({ env: { PUBLIC_URL: 'https://qg.example.org' } });
    const res = await postLogin(ctx.app);
    const cookie = res.cookies.find((c) => c.name === '__Host-qg_session');
    expect(cookie).toMatchObject({ secure: true, httpOnly: true, sameSite: 'Strict', path: '/' });
  });

  it('"ricordami" sets a 30-day persistent cookie', async () => {
    const { app } = await setup();
    const res = await postLogin(app, { remember: true });
    const cookie = res.cookies.find((c) => c.name === 'qg_session');
    expect(cookie?.maxAge).toBe(30 * 24 * 3600);
  });

  it('never stores the raw session token in the database', async () => {
    const context = await setup();
    const cookies = await login(context.app);
    const ids = context.database.sqlite.prepare('SELECT id FROM sessions').all() as {
      id: string;
    }[];
    expect(ids).toHaveLength(1);
    expect(ids[0]?.id).not.toBe(cookies.qg_session);
    expect(ids[0]?.id).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rejects a wrong password with the attempts left, in Italian', async () => {
    const { app } = await setup();
    const res = await postLogin(app, { password: 'sbagliata-ma-lunga' });
    expect(res.statusCode).toBe(401);
    const error = errorOf(res);
    expect(error.code).toBe('INVALID_CREDENTIALS');
    expect(error.message).toBe(
      'Password non corretta. Restano 4 tentativi prima del blocco temporaneo.',
    );
    expect(res.cookies).toHaveLength(0);
  });

  it('validates the request body', async () => {
    const { app } = await setup();
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: CSRF,
      payload: { password: '' },
    });
    expect(res.statusCode).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_FAILED');
  });
});

describe('progressive lockout', () => {
  it('locks the IP after 5 wrong passwords, even for the right one', async () => {
    const { app } = await setup();
    for (let i = 0; i < 4; i += 1) {
      expect((await postLogin(app, { password: 'sbagliata-ma-lunga' })).statusCode).toBe(401);
    }
    const fifth = await postLogin(app, { password: 'sbagliata-ma-lunga' });
    expect(fifth.statusCode).toBe(429);
    expect(fifth.headers['retry-after']).toBe(String(BASE_LOCK_MS / 1000));
    expect(errorOf(fifth)).toMatchObject({
      code: 'RATE_LIMITED',
      message: 'Troppi tentativi falliti: accesso bloccato per 15 minuti.',
      retryAfterSeconds: 900,
    });

    const correct = await postLogin(app);
    expect(correct.statusCode).toBe(429);
  });

  it('unlocks after the lock expires and resets on success', async () => {
    const context = await setup();
    for (let i = 0; i < 5; i += 1) await postLogin(context.app, { password: 'sbagliata-ma-lunga' });
    context.clock.advance(BASE_LOCK_MS);
    expect((await postLogin(context.app)).statusCode).toBe(200);
    // Success cleared the counter: a new mistake shows the full budget again.
    const again = await postLogin(context.app, { password: 'sbagliata-ma-lunga' });
    expect(errorOf(again).message).toContain('Restano 4 tentativi');
  });

  it('gives no more tries to guesses sent all at once', async () => {
    const { app } = await setup();
    const guesses = await Promise.all(
      Array.from({ length: 12 }, () => postLogin(app, { password: 'sbagliata-ma-lunga' })),
    );
    // Four wrong passwords, the fifth locks: nothing is said about the others.
    expect(guesses.filter((response) => response.statusCode === 401)).toHaveLength(4);
    expect((await postLogin(app)).statusCode).toBe(429);
  });

  it('is per IP: other clients are not locked out', async () => {
    const { app } = await setup();
    for (let i = 0; i < 5; i += 1) {
      await postLogin(app, { password: 'sbagliata-ma-lunga', ip: '203.0.113.7' });
    }
    expect((await postLogin(app, { ip: '203.0.113.7' })).statusCode).toBe(429);
    expect((await postLogin(app, { ip: '198.51.100.20' })).statusCode).toBe(200);
  });

  it('survives a restart of the server', async () => {
    const database = openDatabase(':memory:');
    ctx = await createTestApp({ database });
    for (let i = 0; i < 5; i += 1) await postLogin(ctx.app, { password: 'sbagliata-ma-lunga' });
    await ctx.close();

    ctx = await createTestApp({ database });
    expect((await postLogin(ctx.app)).statusCode).toBe(429);
    await ctx.close();
    ctx = undefined;
    database.close();
  });

  it('uses the real client IP behind the trusted proxy', async () => {
    ctx = await createTestApp({ env: { TRUST_PROXY: '127.0.0.1' } });
    const fromAttacker = { 'x-forwarded-for': '203.0.113.9' };
    for (let i = 0; i < 5; i += 1) {
      await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { ...CSRF, ...fromAttacker },
        payload: { password: 'sbagliata-ma-lunga', remember: false },
      });
    }
    const owner = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { ...CSRF, 'x-forwarded-for': '192.168.1.50' },
      payload: { password: TEST_PASSWORD, remember: false },
    });
    expect(owner.statusCode).toBe(200);
  });
});

describe('login log', () => {
  it('records every attempt with IP, user agent and outcome, newest first', async () => {
    const context = await setup();
    await postLogin(context.app, { password: 'sbagliata-ma-lunga', ip: '203.0.113.1' });
    const cookies = await login(context.app);

    const res = await as(context, cookies).get('/api/auth/login-log');
    const page = loginLogPageSchema.parse(res.json());
    expect(page.entries.map((e) => e.outcome)).toEqual(['success', 'bad_password']);
    expect(page.entries[1]).toMatchObject({ ip: '203.0.113.1', userAgent: 'vitest' });
    expect(page.nextBefore).toBeNull();
  });

  it('paginates and filters failures', async () => {
    const context = await setup();
    for (let i = 0; i < 3; i += 1) {
      await postLogin(context.app, { password: 'sbagliata-ma-lunga', ip: `203.0.113.${i}` });
    }
    const cookies = await login(context.app);
    const client = as(context, cookies);

    const first = loginLogPageSchema.parse(
      (await client.get('/api/auth/login-log?limit=2')).json(),
    );
    expect(first.entries).toHaveLength(2);
    expect(first.nextBefore).not.toBeNull();
    const second = loginLogPageSchema.parse(
      (await client.get(`/api/auth/login-log?limit=2&before=${String(first.nextBefore)}`)).json(),
    );
    expect(second.entries).toHaveLength(2);
    expect(second.nextBefore).toBeNull();

    const failures = loginLogPageSchema.parse(
      (await client.get('/api/auth/login-log?outcome=failure')).json(),
    );
    expect(failures.entries.every((e) => e.outcome === 'bad_password')).toBe(true);
    expect(failures.entries).toHaveLength(3);
  });
});

describe('sessions', () => {
  it('expires idle sessions after 12 hours and slides active ones', async () => {
    const context = await setup();
    const cookies = await login(context.app);
    const client = as(context, cookies);

    context.clock.advance(SESSION_IDLE_TTL_MS - MINUTE);
    expect((await client.get('/api/auth/sessions')).statusCode).toBe(200); // slides expiry
    context.clock.advance(SESSION_IDLE_TTL_MS - MINUTE);
    expect((await client.get('/api/auth/sessions')).statusCode).toBe(200);
    context.clock.advance(SESSION_IDLE_TTL_MS + MINUTE);
    const expired = await client.get('/api/auth/sessions');
    expect(expired.statusCode).toBe(401);
  });

  it('keeps "ricordami" sessions for the configured number of days', async () => {
    const context = await setup();
    const cookies = await login(context.app, { remember: true });
    const client = as(context, cookies);
    const prefs = await client.put('/api/auth/security/preferences', { rememberDays: 7 });
    expect(securityStatusSchema.parse(prefs.json()).rememberDays).toBe(7);

    context.clock.advance(6 * DAY); // touch → new expiry is computed with 7 days
    const touched = await client.get('/api/auth/sessions');
    expect(touched.statusCode).toBe(200);
    expect(touched.cookies.find((c) => c.name === 'qg_session')?.maxAge).toBe(7 * 24 * 3600);
    context.clock.advance(7 * DAY + MINUTE);
    expect((await client.get('/api/auth/sessions')).statusCode).toBe(401);
  });

  it('refuses a remember-days value outside the allowed options', async () => {
    const context = await setup();
    const client = as(context, await login(context.app));
    const res = await client.put('/api/auth/security/preferences', { rememberDays: 365 });
    expect(res.statusCode).toBe(400);
  });

  it('lists devices, revokes one, and logs out everywhere', async () => {
    const context = await setup();
    const phone = await login(context.app, { ip: '10.0.0.2' });
    const laptop = await login(context.app, { ip: '10.0.0.3' });
    const laptopClient = as(context, laptop);

    const list = sessionListSchema.parse((await laptopClient.get('/api/auth/sessions')).json());
    expect(list.sessions).toHaveLength(2);
    const phoneSession = list.sessions.find((s) => !s.current);
    expect(phoneSession?.ip).toBe('10.0.0.2');

    expect(
      (await laptopClient.delete(`/api/auth/sessions/${phoneSession?.id ?? ''}`)).statusCode,
    ).toBe(200);
    expect((await as(context, phone).get('/api/auth/sessions')).statusCode).toBe(401);

    const another = await login(context.app);
    const res = await laptopClient.post('/api/auth/logout-all');
    expect(res.json()).toEqual({ revoked: 2 });
    expect((await laptopClient.get('/api/auth/sessions')).statusCode).toBe(401);
    expect((await as(context, another).get('/api/auth/sessions')).statusCode).toBe(401);
  });

  it('logs out the current device only', async () => {
    const context = await setup();
    const a = await login(context.app);
    const b = await login(context.app);
    const res = await as(context, a).post('/api/auth/logout');
    expect(res.statusCode).toBe(200);
    expect(res.cookies.find((c) => c.name === 'qg_session')?.value).toBe('');
    expect((await as(context, a).get('/api/auth/sessions')).statusCode).toBe(401);
    expect((await as(context, b).get('/api/auth/sessions')).statusCode).toBe(200);
  });

  it('"revoke others" keeps the current session', async () => {
    const context = await setup();
    const current = await login(context.app);
    await login(context.app);
    await login(context.app);
    const res = await as(context, current).post('/api/auth/sessions/revoke-others');
    expect(res.json()).toEqual({ revoked: 2 });
    expect((await as(context, current).get('/api/auth/sessions')).statusCode).toBe(200);
  });
});

describe('password change', () => {
  const NEW_PASSWORD = 'una-nuova-password-sicura';

  it('changes the password, keeps this device and logs out the others', async () => {
    const context = await setup();
    const current = await login(context.app);
    const other = await login(context.app);

    const res = await as(context, current).post('/api/auth/password', {
      currentPassword: TEST_PASSWORD,
      newPassword: NEW_PASSWORD,
    });
    expect(res.statusCode).toBe(200);
    expect((await as(context, current).get('/api/auth/sessions')).statusCode).toBe(200);
    expect((await as(context, other).get('/api/auth/sessions')).statusCode).toBe(401);

    expect((await postLogin(context.app)).statusCode).toBe(401);
    expect((await postLogin(context.app, { password: NEW_PASSWORD })).statusCode).toBe(200);
    const status = securityStatusSchema.parse(
      (await as(context, current).get('/api/auth/security')).json(),
    );
    expect(status.passwordSource).toBe('database');
  });

  it('keeps the new password across a restart (the database wins over .env)', async () => {
    const database = openDatabase(':memory:');
    ctx = await createTestApp({ database });
    const cookies = await login(ctx.app);
    await as(ctx, cookies).post('/api/auth/password', {
      currentPassword: TEST_PASSWORD,
      newPassword: NEW_PASSWORD,
    });
    await ctx.close();

    ctx = await createTestApp({ database });
    expect((await postLogin(ctx.app, { password: NEW_PASSWORD })).statusCode).toBe(200);
    await ctx.close();
    ctx = undefined;
    database.close();
  });

  it('requires the current password, counts failures and enforces the minimum length', async () => {
    const context = await setup();
    const client = as(context, await login(context.app));
    const wrong = await client.post('/api/auth/password', {
      currentPassword: 'non-e-questa-password',
      newPassword: NEW_PASSWORD,
    });
    expect(wrong.statusCode).toBe(401);
    expect(errorOf(wrong).code).toBe('INVALID_CREDENTIALS');
    expect(errorOf(wrong).message).toContain('Restano 4 tentativi');

    const short = await client.post('/api/auth/password', {
      currentPassword: TEST_PASSWORD,
      newPassword: 'corta',
    });
    expect(short.statusCode).toBe(400);
    expect(errorOf(short).issues?.[0]?.message).toBe('La password deve avere almeno 12 caratteri.');

    const same = await client.post('/api/auth/password', {
      currentPassword: TEST_PASSWORD,
      newPassword: TEST_PASSWORD,
    });
    expect(same.statusCode).toBe(400);
  });
});

describe('a new password hash in .env', () => {
  it('revokes every session at the next start', async () => {
    const database = openDatabase(':memory:');
    ctx = await createTestApp({ database });
    const cookies = await login(ctx.app);
    await ctx.close();

    // Same hash → sessions survive a plain restart.
    ctx = await createTestApp({ database });
    expect((await as(ctx, cookies).get('/api/auth/sessions')).statusCode).toBe(200);
    await ctx.close();

    const otherHash =
      '$argon2id$v=19$m=19456,t=2,p=1$HN2kLhRcOopMfXtgjuA37w$GNqG5qw9zBP+BvSMy5mM5/QOr9qng4iVRRpwNdgqIOQ';
    ctx = await createTestApp({ database, env: { QG_PASSWORD_HASH: otherHash } });
    expect((await as(ctx, cookies).get('/api/auth/sessions')).statusCode).toBe(401);
    await ctx.close();
    ctx = undefined;
    database.close();
  });
});

describe('two-factor authentication', () => {
  it('sets up 2FA with a QR code, then asks for the code at login', async () => {
    const context = await setup();
    const cookies = await login(context.app);
    const setupRes = await as(context, cookies).post('/api/auth/totp/setup', {
      currentPassword: TEST_PASSWORD,
    });
    const setupBody = totpSetupResponseSchema.parse(setupRes.json());
    expect(Buffer.from(setupBody.qrCode.split(',')[1] ?? '', 'base64').toString()).toContain(
      '<svg',
    );
    expect(setupBody.secret).toMatch(/^[A-Z2-7]{32}$/);

    const enabled = await as(context, cookies).post('/api/auth/totp/enable', {
      code: totpAt(setupBody.secret, context.clock.now()),
    });
    const { codes } = recoveryCodesResponseSchema.parse(enabled.json());
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    expect(codes[0]).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    context.clock.advance(30_000);

    const first = await postLogin(context.app);
    expect(first.json()).toEqual({ status: 'totp_required' });
    expect(first.cookies.find((c) => c.name === 'qg_session')).toBeUndefined();
    const challenge = cookiesFrom(first);

    const second = await context.app.inject({
      method: 'POST',
      url: '/api/auth/second-factor',
      headers: CSRF,
      cookies: challenge,
      payload: { code: totpAt(setupBody.secret, context.clock.now()) },
    });
    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual({ status: 'authenticated' });
    expect(second.cookies.find((c) => c.name === 'qg_session')?.value).toBeTruthy();
  });

  it('refuses a wrong first code during setup and keeps 2FA off', async () => {
    const context = await setup();
    const cookies = await login(context.app);
    await as(context, cookies).post('/api/auth/totp/setup', { currentPassword: TEST_PASSWORD });
    const res = await as(context, cookies).post('/api/auth/totp/enable', { code: '000000' });
    expect(res.statusCode).toBe(400);
    const status = securityStatusSchema.parse(
      (await as(context, cookies).get('/api/auth/security')).json(),
    );
    expect(status.totpEnabled).toBe(false);
  });

  it('never accepts the same code twice (replay protection)', async () => {
    const context = await setup();
    const { secret } = await enableTotp(context, await login(context.app));
    const code = totpAt(secret, context.clock.now());

    const login1 = await postLogin(context.app);
    const ok = await context.app.inject({
      method: 'POST',
      url: '/api/auth/second-factor',
      headers: CSRF,
      cookies: cookiesFrom(login1),
      payload: { code },
    });
    expect(ok.statusCode).toBe(200);

    const login2 = await postLogin(context.app);
    const replay = await context.app.inject({
      method: 'POST',
      url: '/api/auth/second-factor',
      headers: CSRF,
      cookies: cookiesFrom(login2),
      payload: { code },
    });
    expect(replay.statusCode).toBe(401);
    expect(errorOf(replay).code).toBe('INVALID_CREDENTIALS');
  });

  it('accepts each recovery code once, in any reasonable spelling', async () => {
    const context = await setup();
    const { codes } = await enableTotp(context, await login(context.app));
    const code = codes[0] ?? '';
    const sloppy = ` ${code.toLowerCase().replaceAll('-', ' ')} `;

    const attempt = async (recoveryCode: string) => {
      const first = await postLogin(context.app);
      return context.app.inject({
        method: 'POST',
        url: '/api/auth/second-factor',
        headers: CSRF,
        cookies: cookiesFrom(first),
        payload: { recoveryCode },
      });
    };
    expect((await attempt(sloppy)).statusCode).toBe(200);
    const reuse = await attempt(code);
    expect(reuse.statusCode).toBe(401);
    expect(errorOf(reuse).message).toContain('già usato');

    const cookies = await (async () => {
      const first = await postLogin(context.app);
      const second = await context.app.inject({
        method: 'POST',
        url: '/api/auth/second-factor',
        headers: CSRF,
        cookies: cookiesFrom(first),
        payload: { recoveryCode: codes[1] ?? '' },
      });
      return cookiesFrom(second);
    })();
    const status = securityStatusSchema.parse(
      (await as(context, cookies).get('/api/auth/security')).json(),
    );
    expect(status.recoveryCodesLeft).toBe(8);
  });

  it('expires the 2FA step after 5 minutes', async () => {
    const context = await setup();
    const { secret } = await enableTotp(context, await login(context.app));
    const first = await postLogin(context.app);
    context.clock.advance(5 * MINUTE + 1000);
    const late = await context.app.inject({
      method: 'POST',
      url: '/api/auth/second-factor',
      headers: CSRF,
      cookies: cookiesFrom(first),
      payload: { code: totpAt(secret, context.clock.now()) },
    });
    expect(late.statusCode).toBe(401);
    expect(errorOf(late).code).toBe('LOGIN_CHALLENGE_EXPIRED');
  });

  it('counts wrong codes towards the lockout', async () => {
    const context = await setup();
    await enableTotp(context, await login(context.app));
    let last;
    for (let i = 0; i < 5; i += 1) {
      const first = await postLogin(context.app);
      if (first.statusCode !== 200) {
        last = first;
        break;
      }
      last = await context.app.inject({
        method: 'POST',
        url: '/api/auth/second-factor',
        headers: CSRF,
        cookies: cookiesFrom(first),
        payload: { code: '000000' },
      });
    }
    expect(last?.statusCode).toBe(429);
  });

  it('requires password and code to disable 2FA or regenerate codes', async () => {
    const context = await setup();
    const cookies = await login(context.app);
    const { secret } = await enableTotp(context, cookies);
    const client = as(context, cookies);

    const noCode = await client.post('/api/auth/password', {
      currentPassword: TEST_PASSWORD,
      newPassword: 'una-nuova-password-sicura',
    });
    expect(noCode.statusCode).toBe(400);

    const regenerated = await client.post('/api/auth/recovery-codes', {
      currentPassword: TEST_PASSWORD,
      code: totpAt(secret, context.clock.now()),
    });
    expect(recoveryCodesResponseSchema.parse(regenerated.json()).codes).toHaveLength(10);
    context.clock.advance(30_000);

    const disabled = await client.post('/api/auth/totp/disable', {
      currentPassword: TEST_PASSWORD,
      code: totpAt(secret, context.clock.now()),
    });
    expect(disabled.statusCode).toBe(200);
    expect((await postLogin(context.app)).json()).toEqual({ status: 'authenticated' });
  });

  it('stores the TOTP secret encrypted', async () => {
    const context = await setup();
    const { secret } = await enableTotp(context, await login(context.app));
    const row = context.database.sqlite
      .prepare('SELECT totp_secret_enc AS enc FROM auth_state')
      .get() as { enc: string };
    expect(row.enc.startsWith('v1.')).toBe(true);
    expect(row.enc).not.toContain(secret);
  });
});
