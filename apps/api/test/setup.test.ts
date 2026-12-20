import { afterEach, describe, expect, it } from 'vitest';
import { sessionStateSchema } from '@qg/shared';
import { TEST_PASSWORD } from './fixtures';
import { CSRF, createTestApp, login, type TestContext } from './helpers';

let ctx: TestContext | undefined;
afterEach(async () => {
  await ctx?.close();
  ctx = undefined;
});

const PASSWORD = 'una frase lunga per la prova';

async function fresh() {
  ctx = await createTestApp({ env: { QG_PASSWORD_HASH: '' } });
  const { app } = ctx;
  const code = app.qg.auth.setupCode;
  if (code === null) throw new Error('no setup code');
  const post = (url: string, payload: object) =>
    app.inject({ method: 'POST', url, payload, headers: CSRF });
  const state = async () =>
    sessionStateSchema.parse((await app.inject({ url: '/api/auth/session' })).json());
  return { app, code, post, state };
}

describe('first start', () => {
  it('creates the account once, with the code of the server log', async () => {
    const { app, code, post, state } = await fresh();
    expect(await state()).toEqual({ authenticated: false, setupRequired: true });
    expect((await post('/api/auth/login', { password: 'x', remember: false })).statusCode).toBe(
      409,
    );
    const short = await post('/api/auth/setup', { code, password: 'corta' });
    expect(short.statusCode).toBe(400);

    // Typed by hand: lower case, no dashes.
    const typed = code.toLowerCase().replaceAll('-', '');
    const created = await post('/api/auth/setup', { code: typed, password: PASSWORD });
    expect(created.statusCode).toBe(200);
    expect(created.cookies.length).toBeGreaterThan(0);
    expect(await state()).toEqual({ authenticated: false });
    expect(app.qg.auth.setupCode).toBeNull();

    const again = await post('/api/auth/setup', { code, password: 'un’altra frase lunga' });
    expect(again.statusCode).toBe(409);
    const enter = await post('/api/auth/login', { password: PASSWORD, remember: false });
    expect(enter.statusCode).toBe(200);
  });

  it('locks out whoever guesses the code', async () => {
    const { code, post, state } = await fresh();
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const wrong = await post('/api/auth/setup', { code: '0000-0000-0000', password: PASSWORD });
      expect(wrong.statusCode).toBe(attempt < 5 ? 401 : 429);
    }
    expect((await post('/api/auth/setup', { code, password: PASSWORD })).statusCode).toBe(429);
    expect(await state()).toEqual({ authenticated: false, setupRequired: true });
  });

  it('never opens on an installation that has a password', async () => {
    ctx = await createTestApp();
    expect(ctx.app.qg.auth.setupCode).toBeNull();
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/setup',
      payload: { code: '0000-0000-0000', password: PASSWORD },
      headers: CSRF,
    });
    expect(response.statusCode).toBe(409);
    expect(TEST_PASSWORD).not.toBe(PASSWORD);
    await login(ctx.app);
  });
});
