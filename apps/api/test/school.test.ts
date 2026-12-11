import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  apiErrorSchema,
  homeSchema,
  occurrenceListSchema,
  schoolEventListSchema,
  schoolEventSchema,
  schoolSyncStateSchema,
  type SchoolEvent,
} from '@qg/shared';
import { fromRomeWallTime } from '../src/lib/time';
import { CSRF, createTestApp, login, type TestContext } from './helpers';

const FIXTURES = path.join(import.meta.dirname, 'fixtures', 'sogi');
const DAY = 24 * 60 * 60_000;

const contexts: TestContext[] = [];
const dirs: string[] = [];
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.close();
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

/** A register file the test can rewrite between syncs. */
function registerFile(initial: unknown) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qg-sogi-'));
  dirs.push(dir);
  const file = path.join(dir, 'agenda.json');
  const write = (content: unknown) => {
    if (typeof content === 'string' && content.endsWith('.json')) {
      fs.copyFileSync(path.join(FIXTURES, content), file);
    } else {
      fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
    }
  };
  write(initial);
  return { file, write };
}

async function setup(initial: unknown = 'agenda.json') {
  const register = registerFile(initial);
  const ctx = await createTestApp({ schoolFile: register.file });
  contexts.push(ctx);
  const cookies = await login(ctx.app, { remember: true });
  const call = (method: 'GET' | 'POST', url: string, payload?: unknown) =>
    ctx.app.inject({
      method,
      url,
      cookies,
      headers: method === 'GET' ? {} : CSRF,
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
  const sync = async () => {
    const response = await call('POST', '/api/school/sync');
    return {
      response,
      state: response.statusCode === 200 ? schoolSyncStateSchema.parse(response.json()) : null,
    };
  };
  const list = async (query = 'from=2026-11-01&to=2027-02-01') => {
    const response = await call('GET', `/api/school/events?${query}`);
    expect(response.statusCode).toBe(200);
    return schoolEventListSchema.parse(response.json()).events;
  };
  return { ctx, call, sync, list, register };
}

const byTitle = (events: SchoolEvent[], text: string) =>
  events.filter((event) => `${event.title} ${event.description}`.includes(text));

describe('school register sync', () => {
  it('explains when the register is not connected', async () => {
    const ctx = await createTestApp();
    contexts.push(ctx);
    const cookies = await login(ctx.app);
    const status = await ctx.app.inject({ method: 'GET', url: '/api/school/status', cookies });
    expect(schoolSyncStateSchema.parse(status.json())).toMatchObject({
      configured: false,
      source: null,
      lastSuccessAt: null,
    });
    const sync = await ctx.app.inject({
      method: 'POST',
      url: '/api/school/sync',
      cookies,
      headers: CSRF,
    });
    expect(sync.statusCode).toBe(503);
    expect(apiErrorSchema.parse(sync.json()).error.code).toBe('SCHOOL_NOT_CONFIGURED');
  });

  it('imports the agenda: dates, subjects, duplicates and unreadable items', async () => {
    const { sync, list, call } = await setup();
    const { state } = await sync();
    expect(state).toMatchObject({
      configured: true,
      source: 'file',
      running: false,
      lastError: null,
      lastAttemptAt: '2026-12-01T20:00:00.000Z',
      lastSuccessAt: '2026-12-01T20:00:00.000Z',
      window: { from: '2026-11-01', to: '2027-05-30' },
      lastResult: {
        received: 12,
        created: 10,
        updated: 0,
        unchanged: 0,
        removed: 0,
        restored: 0,
        duplicates: 1,
        skipped: 1,
      },
    });
    expect(state?.lastResult?.warnings).toEqual([
      'Evento n. 12: data di inizio non valida «data da definire».',
    ]);

    const events = await list();
    expect(events).toHaveLength(10);
    const storia = byTitle(events, 'Storia')[0];
    expect(storia).toMatchObject({
      title: 'Verifica scritta',
      subject: 'Storia',
      kind: 'verifica',
      description: 'Verifica scritta di Storia',
      allDay: false,
      start: '2026-12-11T20:00:00.000Z',
      end: '2026-12-11T21:00:00.000Z',
      sourceColor: '#F2DEDE',
      removedAt: null,
    });
    expect(byTitle(events, 'Matematica')[0]).toMatchObject({
      subject: 'Matematica',
      kind: 'compito',
    });
    expect(byTitle(events, 'Sistemi e reti')[0]?.subject).toBe('Sistemi e reti');
    expect(byTitle(events, 'Colloqui')[0]).toMatchObject({
      subject: null,
      kind: 'appuntamento',
    });
    expect(byTitle(events, 'Assemblea')[0]).toMatchObject({
      title: "Assemblea d'istituto",
      allDay: true,
      start: '2026-12-18',
      end: '2026-12-19',
      description: 'Assemblea degli studenti, l’orario delle lezioni è sospeso.',
    });
    expect(byTitle(events, 'Vacanze')[0]).toMatchObject({
      allDay: true,
      start: '2026-12-23',
      end: '2027-01-07',
    });
    // Two English tests on the same day, the identical repeat counted once.
    expect(byTitle(events, 'Inglese').map((event) => event.start)).toEqual([
      '2026-12-21T18:00:00.000Z',
      '2026-12-21T20:00:00.000Z',
    ]);
    // Without an end: one hour.
    expect(byTitle(events, 'Informatica')[0]).toMatchObject({
      start: '2027-01-11T17:00:00.000Z',
      end: '2027-01-11T18:00:00.000Z',
    });

    const detail = await call('GET', `/api/school/events/${String(storia?.id)}`);
    expect(schoolEventSchema.parse(detail.json())).toEqual(storia);
    expect((await call('GET', '/api/school/events/99999')).statusCode).toBe(404);
  });

  it('answers only the events of the asked dates', async () => {
    const { sync, list } = await setup();
    await sync();
    const week = await list('from=2026-12-14&to=2026-12-21');
    expect(week.map((event) => event.title)).toEqual([
      'Interrogazione',
      'Compiti',
      'Verifica pratica',
      'Colloqui con i docenti',
      "Assemblea d'istituto",
    ]);
    // The holidays span the turn of the year.
    expect((await list('from=2027-01-04&to=2027-01-05')).map((event) => event.title)).toEqual([
      'Vacanze di Natale',
    ]);
  });

  it('never creates duplicates when the same agenda comes back', async () => {
    const { sync, list, ctx } = await setup();
    await sync();
    const first = await list();
    ctx.clock.advance(30 * 60_000);
    const { state } = await sync();
    expect(state?.lastResult).toMatchObject({ created: 0, updated: 0, unchanged: 10, removed: 0 });
    const second = await list();
    expect(second).toEqual(first);
    const rows = ctx.database.sqlite.prepare('SELECT COUNT(*) AS n FROM school_events').get() as {
      n: number;
    };
    expect(rows.n).toBe(10);
  });

  it('updates changed events, adds new ones and hides those gone from the register', async () => {
    const { sync, list, register, ctx, call } = await setup();
    await sync();
    const before = await list();
    const storiaBefore = byTitle(before, 'Storia')[0];

    ctx.clock.advance(60 * 60_000);
    register.write('agenda-aggiornata.json');
    const { state } = await sync();
    expect(state?.lastResult).toMatchObject({
      received: 10,
      created: 1,
      updated: 1,
      unchanged: 8,
      removed: 1,
      restored: 0,
      duplicates: 0,
      skipped: 0,
    });

    const after = await list();
    expect(after).toHaveLength(10);
    // Same identity (day, title, subject): updated in place, new time and description.
    const storiaAfter = byTitle(after, 'Storia')[0];
    expect(storiaAfter).toMatchObject({
      id: storiaBefore?.id,
      start: '2026-12-11T19:30:00.000Z',
      description: "Verifica scritta di Storia: dal Congresso di Vienna all'Unità",
      firstSeenAt: storiaBefore?.firstSeenAt,
      updatedAt: '2026-12-01T21:00:00.000Z',
    });
    expect(byTitle(after, 'equazioni')).toHaveLength(1);
    // The homework is no longer in the register: hidden, but still there when asked for.
    expect(byTitle(after, 'esercizi da pag')).toEqual([]);
    const withRemoved = await list('from=2026-11-01&to=2027-02-01&includeRemoved=1');
    expect(byTitle(withRemoved, 'esercizi da pag')[0]?.removedAt).toBe('2026-12-01T21:00:00.000Z');
    const removedId = byTitle(withRemoved, 'esercizi da pag')[0]?.id;
    expect((await call('GET', `/api/school/events/${String(removedId)}`)).statusCode).toBe(200);

    // It comes back: same row, visible again.
    register.write('agenda.json');
    const { state: again } = await sync();
    expect(again?.lastResult).toMatchObject({ restored: 1, removed: 1, created: 0 });
    const restored = byTitle(await list(), 'esercizi da pag')[0];
    expect(restored).toMatchObject({ id: removedId, removedAt: null });
  });

  it('marks as removed only within the dates the sync covers', async () => {
    const old = {
      start: '2026-09-15T18:00',
      title: 'Verifica d’ingresso',
      description: '<div>Verifica d’ingresso di Matematica</div>',
    };
    const later = {
      start: '2026-12-11T21:00',
      title: 'Verifica scritta',
      description: 'di Storia',
    };
    const { sync, list } = await setup([old, later]);
    await sync();
    expect(await list('from=2026-09-01&to=2026-10-01')).toHaveLength(1);
  });

  it('purges removed events after 30 days', async () => {
    const { sync, list, register, ctx } = await setup();
    await sync();
    register.write('agenda-aggiornata.json');
    await sync();
    // Counted in the database: a month later the login session has expired.
    const count = () =>
      (
        ctx.database.sqlite.prepare('SELECT COUNT(*) AS n FROM school_events').get() as {
          n: number;
        }
      ).n;
    expect(await list('from=2026-11-01&to=2027-02-01&includeRemoved=1')).toHaveLength(11);
    ctx.clock.advance(29 * DAY);
    expect(ctx.app.qg.school.purgeRemoved()).toBe(0);
    ctx.clock.advance(2 * DAY);
    expect(ctx.app.qg.school.purgeRemoved()).toBe(1);
    expect(count()).toBe(10);
  });

  it('leaves the owner’s own calendar events alone', async () => {
    const { sync, call, register } = await setup();
    const calendars = await call('GET', '/api/calendar/calendars');
    const calendarId = calendars.json<{ calendars: { id: number }[] }>().calendars[0]?.id;
    const created = await call('POST', '/api/calendar/events', {
      calendarId,
      title: 'Verifica scritta',
      description: 'Verifica scritta di Storia',
      location: '',
      allDay: false,
      start: new Date(fromRomeWallTime('2026-12-11', 21, 0)).toISOString(),
      end: new Date(fromRomeWallTime('2026-12-11', 22, 0)).toISOString(),
      rrule: null,
      reminders: [],
    });
    expect(created.statusCode).toBe(201);
    const occurrences = async () =>
      occurrenceListSchema.parse(
        (await call('GET', '/api/calendar/occurrences?from=2026-12-01&to=2027-01-01')).json(),
      );
    const before = await occurrences();
    expect(before.events).toHaveLength(1);

    await sync();
    register.write([{ start: '2026-12-30T18:00', title: 'Altro', description: '' }]);
    await sync();
    // The register's events never appear among (or replace) the calendar's own.
    expect(await occurrences()).toEqual(before);
  });

  it('keeps what it has when the register cannot be read', async () => {
    const { sync, list, register } = await setup();
    await sync();
    const imported = await list();

    const failures: [unknown, string][] = [
      ['{ non è json', 'Il file del registro non contiene JSON valido.'],
      [{ events: [] }, 'La risposta del registro non è un elenco di eventi.'],
      [
        [{ start: 'presto' }, { title: 'senza data' }],
        'Nessun evento del registro è leggibile (2 scartati). Evento n. 1: data di inizio non valida «presto».',
      ],
    ];
    for (const [content, message] of failures) {
      register.write(content);
      const { response } = await sync();
      expect(response.statusCode).toBe(502);
      const error = apiErrorSchema.parse(response.json()).error;
      expect(error).toMatchObject({ code: 'SCHOOL_OFFLINE', message });
      expect(await list()).toEqual(imported);
    }

    fs.rmSync(register.file);
    const { response } = await sync();
    expect(apiErrorSchema.parse(response.json()).error.message).toBe(
      'Il file del registro (SOGI_FILE) non esiste.',
    );
    expect(await list()).toEqual(imported);
  });

  it('records the failure and the last good sync in the status', async () => {
    const { sync, register, call, ctx } = await setup();
    await sync();
    ctx.clock.advance(30 * 60_000);
    register.write('nope');
    await sync();
    const state = schoolSyncStateSchema.parse((await call('GET', '/api/school/status')).json());
    expect(state).toMatchObject({
      lastAttemptAt: '2026-12-01T20:30:00.000Z',
      lastSuccessAt: '2026-12-01T20:00:00.000Z',
      lastError: 'Il file del registro non contiene JSON valido.',
      lastResult: { created: 10 },
    });
    // The scheduled sync records the same failure without throwing.
    await expect(ctx.app.qg.school.scheduledSync()).resolves.toBeUndefined();
  });

  it('does not mark everything as removed when the register answers an empty list', async () => {
    const { sync, list, register } = await setup();
    await sync();
    register.write([]);
    const { state } = await sync();
    expect(state?.lastResult).toMatchObject({ received: 0, removed: 0 });
    expect(state?.lastResult?.warnings).toEqual([
      'Il registro non ha restituito eventi: per prudenza nessun evento è stato segnato come rimosso.',
    ]);
    expect(await list()).toHaveLength(10);
  });

  it('joins a sync already running instead of starting another', async () => {
    const { ctx } = await setup();
    const [a, b] = await Promise.all([ctx.app.qg.school.sync(), ctx.app.qg.school.sync()]);
    expect(a).toBe(b);
    expect(a.created).toBe(10);
  });

  it('catches up at startup only when the last sync is old', async () => {
    const { ctx } = await setup();
    await ctx.app.qg.school.catchUp(30 * 60_000);
    expect(ctx.app.qg.school.state().lastResult?.created).toBe(10);
    ctx.clock.advance(10 * 60_000);
    await ctx.app.qg.school.catchUp(30 * 60_000);
    expect(ctx.app.qg.school.state().lastAttemptAt).toBe('2026-12-01T20:00:00.000Z');
  });

  it('protects the routes: login, CSRF header and valid ranges', async () => {
    const { ctx, call } = await setup();
    const anonymous = await ctx.app.inject({ method: 'GET', url: '/api/school/status' });
    expect(anonymous.statusCode).toBe(401);
    const cookies = await login(ctx.app);
    const noHeader = await ctx.app.inject({ method: 'POST', url: '/api/school/sync', cookies });
    expect(noHeader.statusCode).toBe(403);
    expect((await call('GET', '/api/school/events?from=2026-12-10&to=2026-12-01')).statusCode).toBe(
      400,
    );
    expect((await call('GET', '/api/school/events?from=2026-12-10')).statusCode).toBe(400);
  });

  it('shows today’s and tomorrow’s register events on the Home', async () => {
    const register = registerFile('agenda.json');
    const ctx = await createTestApp({
      schoolFile: register.file,
      clockStart: Date.parse('2026-12-11T08:00:00Z'),
    });
    contexts.push(ctx);
    await ctx.app.qg.school.sync();
    const cookies = await login(ctx.app);
    const response = await ctx.app.inject({ method: 'GET', url: '/api/home', cookies });
    expect(response.statusCode).toBe(200);
    const { agenda } = homeSchema.parse(response.json());
    expect(agenda.schoolToday.map((event) => [event.subject, event.kind])).toEqual([
      ['Storia', 'verifica'],
    ]);
    expect(agenda.schoolTomorrow).toEqual([]);
    expect(Object.keys(agenda.calendarColors).length).toBeGreaterThan(0);
  });

  it('refuses an incomplete configuration', async () => {
    await expect(createTestApp({ env: { SOGI_SOURCE: 'file' } })).rejects.toThrow('SOGI_FILE');
    await expect(createTestApp({ env: { SOGI_FILE: '/tmp/x.json' } })).rejects.toThrow(
      'SOGI_SOURCE',
    );
    await expect(createTestApp({ env: { SOGI_SOURCE: 'http' } })).rejects.toThrow('SOGI_SOURCE');
  });
});
