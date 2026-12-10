import { afterEach, describe, expect, it } from 'vitest';
import { apiErrorSchema, schoolEventListSchema, schoolSyncStateSchema } from '@qg/shared';
import { FAKE_SOGI } from './fake-sogi';
import { CSRF, createTestApp, login, type TestContext } from './helpers';

const contexts: TestContext[] = [];
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.close();
});

async function setup() {
  const ctx = await createTestApp({ withSogi: true });
  contexts.push(ctx);
  const cookies = await login(ctx.app, { remember: true });
  const sogi = ctx.http.sogi;
  const sync = () =>
    ctx.app.inject({ method: 'POST', url: '/api/school/sync', cookies, headers: CSRF });
  const status = async () =>
    schoolSyncStateSchema.parse(
      (await ctx.app.inject({ method: 'GET', url: '/api/school/status', cookies })).json(),
    );
  const events = async () =>
    schoolEventListSchema.parse(
      (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/school/events?from=2026-12-01&to=2027-01-01',
          cookies,
        })
      ).json(),
    ).events;
  return { ctx, sogi, sync, status, events };
}

describe('school register over HTTP (fake SOGI)', () => {
  it('logs in and imports the real agenda, raw line breaks included', async () => {
    const { sogi, sync, status, events } = await setup();
    const response = await sync();
    expect(response.statusCode).toBe(200);
    expect(schoolSyncStateSchema.parse(response.json()).lastResult).toMatchObject({
      received: 4,
      created: 4,
      skipped: 0,
    });
    expect(sogi.logins).toBe(1);
    expect(sogi.agendaRequests).toHaveLength(1);
    const request = sogi.agendaRequests[0];
    expect(request?.form).toEqual({
      op: 'agendaHomeAlunno',
      id_classe: FAKE_SOGI.classId,
      idMaterieAlunno: FAKE_SOGI.subjectIds.join(','),
      start: '2026-11-01T00:00:00+01:00',
      end: '2027-05-30T00:00:00+02:00',
    });
    expect(Object.keys(request?.cookies ?? {}).sort()).toEqual(['cambiaClasseAlunno', 'sessione']);

    const list = (await events()).map((event) => [event.start, event.subject, event.kind]);
    expect(list).toEqual([
      ['2026-12-09T20:00:00.000Z', 'Lingua e letteratura italiana', 'verifica'],
      ['2026-12-11T19:00:00.000Z', 'Informatica', 'verifica'],
      ['2026-12-11T20:00:00.000Z', 'Storia', 'verifica'],
      ['2026-12-15T20:00:00.000Z', 'Lingua e letteratura italiana', 'verifica'],
    ]);
    expect(await status()).toMatchObject({
      source: 'http',
      lastError: null,
      loginBlocked: false,
      attemptsLeft: null,
    });
  });

  it('keeps the session between syncs and logs in again once when it expires', async () => {
    const { sogi, sync } = await setup();
    expect((await sync()).statusCode).toBe(200);
    expect((await sync()).statusCode).toBe(200);
    expect(sogi.logins).toBe(1);
    expect(sogi.agendaRequests).toHaveLength(2);

    sogi.expireSessions();
    const third = await sync();
    expect(third.statusCode).toBe(200);
    expect(schoolSyncStateSchema.parse(third.json()).lastResult?.unchanged).toBe(4);
    expect(sogi.logins).toBe(2);
    expect(sogi.agendaRequests).toHaveLength(4);
  });

  it('stops after one new login when the agenda keeps refusing', async () => {
    const { sogi, sync, status } = await setup();
    sogi.agendaRefused = true;
    const response = await sync();
    expect(response.statusCode).toBe(502);
    const error = apiErrorSchema.parse(response.json()).error;
    expect(error.code).toBe('SCHOOL_OFFLINE');
    expect(error.message).toContain('SOGI_CLASS_ID');
    expect(sogi.logins).toBe(1);
    expect(sogi.agendaRequests).toHaveLength(1);
    expect((await status()).loginBlocked).toBe(false);
  });

  it('never retries a refused login on its own', async () => {
    const { ctx, sogi, sync, status, events } = await setup();
    expect((await sync()).statusCode).toBe(200);
    sogi.expireSessions();
    sogi.password = 'una-password-diversa';

    const refused = await sync();
    expect(refused.statusCode).toBe(502);
    const error = apiErrorSchema.parse(refused.json()).error;
    expect(error.code).toBe('SCHOOL_LOGIN_FAILED');
    expect(error.message).toContain('Tentativi rimasti: 9');
    expect(error.message).not.toContain(FAKE_SOGI.password);
    expect(await status()).toMatchObject({ loginBlocked: true, attemptsLeft: 9 });
    expect(await events()).toHaveLength(4);

    // Scheduled syncs and the startup catch-up wait for the owner.
    await ctx.app.qg.school.scheduledSync();
    ctx.clock.advance(2 * 60 * 60_000);
    await ctx.app.qg.school.catchUp(30 * 60_000);
    expect(sogi.logins).toBe(2);
    expect(sogi.attemptsLeft).toBe(9);

    // «Sincronizza adesso» tries again, once per press.
    expect((await sync()).statusCode).toBe(502);
    expect(sogi.logins).toBe(3);
    expect((await status()).attemptsLeft).toBe(8);

    sogi.password = FAKE_SOGI.password;
    expect((await sync()).statusCode).toBe(200);
    expect(await status()).toMatchObject({
      loginBlocked: false,
      attemptsLeft: null,
      lastError: null,
    });
    await ctx.app.qg.school.scheduledSync();
    expect(sogi.agendaRequests.length).toBeGreaterThan(2);
  });

  it('tells an unknown user from a wrong password', async () => {
    const ctx = await createTestApp({ withSogi: true, env: { SOGI_USERNAME: 'qualcun-altro' } });
    contexts.push(ctx);
    await expect(ctx.app.qg.school.sync()).rejects.toThrow('nome utente');
    expect(ctx.http.sogi.attemptsLeft).toBe(10);
  });

  it('keeps the events and retries later when the register is down', async () => {
    const { ctx, sogi, sync, status, events } = await setup();
    expect((await sync()).statusCode).toBe(200);
    sogi.offline = true;
    const down = await sync();
    expect(down.statusCode).toBe(502);
    expect(apiErrorSchema.parse(down.json()).error.code).toBe('SCHOOL_OFFLINE');
    expect(await status()).toMatchObject({ loginBlocked: false });
    expect(await events()).toHaveLength(4);

    sogi.offline = false;
    sogi.failWith = 500;
    sogi.expireSessions();
    await ctx.app.qg.school.scheduledSync();
    expect((await status()).lastError).toContain('errore 500');

    sogi.failWith = null;
    await ctx.app.qg.school.scheduledSync();
    expect((await status()).lastError).toBeNull();
  });

  it('never shows the credentials', async () => {
    const { ctx, sync } = await setup();
    await sync();
    const saved = ctx.database.sqlite
      .prepare("SELECT value FROM settings WHERE key = 'school.sync'")
      .get() as { value: string };
    for (const text of [saved.value, JSON.stringify(ctx.app.qg.school.state())]) {
      expect(text).not.toContain(FAKE_SOGI.password);
      expect(text).not.toContain(FAKE_SOGI.username);
    }
  });

  it('needs every SOGI_* variable, and https in production', async () => {
    await expect(
      createTestApp({ withSogi: true, env: { SOGI_SUBJECT_IDS: '' } }),
    ).rejects.toThrow();
    await expect(
      createTestApp({ env: { SOGI_SOURCE: 'http', SOGI_USERNAME: 'x' } }),
    ).rejects.toThrow('SOGI_LOGIN_URL, SOGI_PASSWORD, SOGI_CLASS_ID, SOGI_SUBJECT_IDS');
    await expect(createTestApp({ env: { SOGI_PASSWORD: 'x' } })).rejects.toThrow(
      'manca SOGI_SOURCE',
    );
    await expect(
      createTestApp({
        withSogi: true,
        env: { NODE_ENV: 'production', PUBLIC_URL: 'https://qg.example.com' },
      }),
    ).rejects.toThrow('https://');
  });
});
