import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import {
  apiErrorSchema,
  backupListSchema,
  backupSchema,
  captureResultSchema,
  cardListSchema,
  categoryListSchema,
  entryDetailSchema,
  habitHistorySchema,
  habitListSchema,
  habitSchema,
  homeSchema,
  HOME_WIDGET_IDS,
  homeWidgetsSchema,
  reviewAnswerResultSchema,
  reviewQueueSchema,
  reviewStatsSchema,
  reviewUndoResultSchema,
  homeWeatherSchema,
  weatherCitiesSchema,
  weatherDetailsSchema,
  weatherPlacesSchema,
  weatherSchema,
  type HabitInput,
} from '@qg/shared';
import { openDatabase } from '../src/db/client';
import { restoreDatabase, RestoreError } from '../src/modules/backup/restore';
import { CSRF, createTestApp, login, type TestAppOptions, type TestContext } from './helpers';

const contexts: TestContext[] = [];
const tempDirs: string[] = [];
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.close();
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qg-daily-'));
  tempDirs.push(dir);
  return dir;
}

/** Wednesday 2 December 2026, 10:00 in Italy. */
const WEDNESDAY_10 = Date.UTC(2026, 11, 2, 9, 0, 0);

async function setup(options: TestAppOptions = {}) {
  const ctx = await createTestApp({
    clockStart: WEDNESDAY_10,
    ...options,
    env: { DATA_DIR: tempDir(), ...options.env },
  });
  contexts.push(ctx);
  const cookies = await login(ctx.app, { remember: true });
  const call = (
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    payload?: unknown,
  ) =>
    ctx.app.inject({
      method,
      url,
      cookies,
      headers: method === 'GET' ? {} : CSRF,
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
  const categories = categoryListSchema.parse(
    (await call('GET', '/api/diary/categories')).json(),
  ).categories;
  const categoryId = (name: string) => {
    const found = categories.find((category) => category.name === name);
    if (!found) throw new Error(`missing category ${name}`);
    return found.id;
  };
  const createEntry = async (
    body: string,
    category = 'Cose imparate',
    occurredAt = new Date(ctx.clock.now()).toISOString(),
  ) => {
    const response = await call('POST', '/api/diary/entries', {
      title: body.split('\n')[0]?.slice(0, 50) ?? null,
      body,
      occurredAt,
      categoryId: categoryId(category),
      important: false,
      pinned: false,
      review: false,
      private: false,
      tags: [],
    });
    expect(response.statusCode).toBe(201);
    return entryDetailSchema.parse(response.json());
  };
  return { ctx, call, createEntry, categoryId };
}

const DAILY: HabitInput = {
  name: 'Leggere',
  icon: '📚',
  color: '#2563eb',
  frequency: 'daily',
  target: 1,
  weekdays: [1, 2, 3, 4, 5, 6, 7],
};

describe('habits', () => {
  it('creates, ticks, archives, reorders and deletes habits', async () => {
    const { call } = await setup();
    const created = habitSchema.parse((await call('POST', '/api/habits', DAILY)).json());
    expect(created.today).toEqual({ date: '2026-12-02', count: 0, due: true, done: false });

    let response = await call('PUT', `/api/habits/${String(created.id)}/days/2026-12-01`, {
      count: 1,
    });
    expect(response.statusCode).toBe(200);
    response = await call('PUT', `/api/habits/${String(created.id)}/days/2026-12-02`, {
      count: 1,
    });
    const ticked = habitSchema.parse(response.json());
    expect(ticked.today.done).toBe(true);
    expect(ticked.streak).toBe(2);
    // Logging before the creation day moves the start back: the history is not lost.
    expect(ticked.consistency).toBe(100);

    // Untick, future days and too-old days.
    response = await call('PUT', `/api/habits/${String(created.id)}/days/2026-12-02`, {
      count: 0,
    });
    expect(habitSchema.parse(response.json()).streak).toBe(1);
    response = await call('PUT', `/api/habits/${String(created.id)}/days/2026-12-03`, {
      count: 1,
    });
    expect(response.statusCode).toBe(400);
    expect(apiErrorSchema.parse(response.json()).error.message).toBe(
      'Non puoi segnare un giorno futuro.',
    );
    response = await call('PUT', `/api/habits/${String(created.id)}/days/2024-01-01`, {
      count: 1,
    });
    expect(response.statusCode).toBe(400);

    const history = habitHistorySchema.parse(
      (await call('GET', `/api/habits/${String(created.id)}/history`)).json(),
    );
    expect(history.to).toBe('2026-12-02');
    expect(history.days).toHaveLength(371);
    expect(history.days.at(-2)).toMatchObject({ date: '2026-12-01', count: 1, done: true });

    const weekly = habitSchema.parse(
      (
        await call('POST', '/api/habits', {
          ...DAILY,
          name: 'Palestra',
          frequency: 'weekly',
          target: 3,
          weekdays: [1],
        })
      ).json(),
    );
    // Weekly habits are due every day: any day counts.
    expect(weekly.weekdays).toEqual([1, 2, 3, 4, 5, 6, 7]);

    response = await call('PUT', '/api/habits/order', { ids: [weekly.id, created.id] });
    expect(habitListSchema.parse(response.json()).habits.map((habit) => habit.name)).toEqual([
      'Palestra',
      'Leggere',
    ]);

    response = await call('PUT', `/api/habits/${String(weekly.id)}`, {
      ...DAILY,
      name: 'Palestra',
      frequency: 'weekly',
      target: 3,
      archived: true,
    });
    expect(habitSchema.parse(response.json()).archived).toBe(true);
    let list = habitListSchema.parse((await call('GET', '/api/habits')).json());
    expect(list.habits.map((habit) => habit.name)).toEqual(['Leggere']);
    list = habitListSchema.parse((await call('GET', '/api/habits?archived=true')).json());
    expect(list.habits.map((habit) => habit.name)).toEqual(['Palestra']);

    expect((await call('DELETE', `/api/habits/${String(weekly.id)}`)).statusCode).toBe(200);
    expect((await call('GET', `/api/habits/${String(weekly.id)}`)).statusCode).toBe(404);

    response = await call('POST', '/api/habits', { ...DAILY, name: ' ', weekdays: [] });
    expect(response.statusCode).toBe(400);
  });
});

describe('review', () => {
  it('makes cards from entries of review categories only', async () => {
    const { call, createEntry } = await setup();
    const note = await createEntry('Il TCP usa un handshake in tre passi');
    const diary = await createEntry('Spesa fatta', 'Appunti');

    let response = await call('POST', '/api/review/cards', {
      entryId: diary.id,
      kind: 'basic',
      front: 'Cosa ho comprato?',
      back: 'Latte',
    });
    expect(response.statusCode).toBe(400);
    expect(apiErrorSchema.parse(response.json()).error.message).toContain('«Appunti»');

    response = await call('POST', '/api/review/cards', {
      entryId: note.id,
      kind: 'cloze',
      text: 'Niente lacune qui',
      extra: '',
    });
    expect(response.statusCode).toBe(400);

    response = await call('POST', '/api/review/cards', {
      entryId: note.id,
      kind: 'basic',
      front: 'Quanti passi ha l’handshake TCP?',
      back: 'Tre: SYN, SYN-ACK, ACK',
    });
    expect(response.statusCode).toBe(201);
    const [basic] = cardListSchema.parse(response.json()).cards;
    expect(basic).toMatchObject({ kind: 'basic', state: 'new', entryId: note.id, reps: 0 });
  });

  it('runs a session: queue, answers, undo, limits, tags and statistics', async () => {
    const { ctx, call, createEntry } = await setup();
    const reti = await createEntry('Appunti di #scuola/reti sul modello OSI');
    const storia = await createEntry('La rivoluzione francese #storia', 'Nozioni');
    let response = await call('POST', '/api/review/cards', {
      entryId: reti.id,
      kind: 'cloze',
      text: 'Il livello {{c1::3}} del modello OSI è la {{c2::rete}}.',
      extra: 'Pila ISO/OSI',
    });
    const cloze = cardListSchema.parse(response.json()).cards;
    expect(cloze.map((card) => card.clozeOrdinal)).toEqual([1, 2]);
    expect(new Set(cloze.map((card) => card.groupId)).size).toBe(1);
    await call('POST', '/api/review/cards', {
      entryId: storia.id,
      kind: 'basic',
      front: 'Anno della presa della Bastiglia?',
      back: '1789',
    });

    let queue = reviewQueueSchema.parse((await call('GET', '/api/review/queue')).json());
    expect(queue.counts).toEqual({ new: 3, learning: 0, review: 0, total: 3 });
    expect(queue.cards).toHaveLength(3);
    const first = queue.cards[0];
    if (!first) throw new Error('empty queue');
    // Again comes back within minutes, Easy in days.
    expect(first.intervals[1]).toBeLessThan(0.01);
    expect(first.intervals[4]).toBeGreaterThan(1);
    expect(first.intervals[1]).toBeLessThan(first.intervals[3]);

    // Only one tag (children included).
    queue = reviewQueueSchema.parse((await call('GET', '/api/review/queue?tag=scuola')).json());
    expect(queue.counts.total).toBe(2);

    response = await call('POST', `/api/review/cards/${String(first.id)}/answer`, {
      rating: 3,
      durationMs: 4000,
    });
    const answered = reviewAnswerResultSchema.parse(response.json()).card;
    expect(answered.reps).toBe(1);
    expect(answered.state).not.toBe('new');
    queue = reviewQueueSchema.parse((await call('GET', '/api/review/queue')).json());
    expect(queue.counts.new).toBe(2);

    // Undo puts the card back as it was.
    const undone = reviewUndoResultSchema.parse((await call('POST', '/api/review/undo')).json());
    expect(undone.card).toMatchObject({ id: first.id, state: 'new', reps: 0 });
    queue = reviewQueueSchema.parse((await call('GET', '/api/review/queue')).json());
    expect(queue.counts.new).toBe(3);

    // "Again" keeps a card in learning: it is back in the queue a minute later.
    await call('POST', `/api/review/cards/${String(first.id)}/answer`, {
      rating: 1,
      durationMs: 90 * 60_000,
    });
    ctx.clock.advance(2 * 60_000);
    queue = reviewQueueSchema.parse((await call('GET', '/api/review/queue')).json());
    expect(queue.cards[0]?.id).toBe(first.id);
    expect(queue.counts).toMatchObject({ new: 2, learning: 1 });

    // New cards per day.
    response = await call('PUT', '/api/review/settings', { newPerDay: 1, desiredRetention: 0.9 });
    expect(response.statusCode).toBe(200);
    queue = reviewQueueSchema.parse((await call('GET', '/api/review/queue')).json());
    // One new card was already introduced today: none left.
    expect(queue.counts.new).toBe(0);
    await call('PUT', '/api/review/settings', { newPerDay: 20, desiredRetention: 0.9 });

    // Suspended cards and entries in the trash leave the queue.
    const storiaCard = cardListSchema
      .parse((await call('GET', `/api/review/cards?entryId=${storia.id}`)).json())
      .cards.at(0);
    await call('PUT', `/api/review/cards/${String(storiaCard?.id)}/suspended`, {
      suspended: true,
    });
    await call('DELETE', `/api/diary/entries/${reti.id}`);
    queue = reviewQueueSchema.parse((await call('GET', '/api/review/queue')).json());
    expect(queue.counts.total).toBe(0);
    expect(queue.cards).toEqual([]);
    // The browser still lists suspended cards; those of trashed entries are gone.
    expect(
      cardListSchema
        .parse((await call('GET', '/api/review/cards')).json())
        .cards.map((card) => [card.id, card.suspended]),
    ).toEqual([[storiaCard?.id, true]]);
    await call('POST', `/api/diary/entries/${reti.id}/restore`);

    const stats = reviewStatsSchema.parse((await call('GET', '/api/review/stats')).json());
    expect(stats.totalCards).toBe(3);
    expect(stats.suspended).toBe(1);
    expect(stats.reviewedToday).toBe(1);
    expect(stats.history).toHaveLength(30);
    expect(stats.history.at(-1)).toEqual({ date: '2026-12-02', count: 1 });
    expect(stats.forecast).toHaveLength(14);
    expect(stats.forecast[0]?.count).toBe(1);
  });

  it('edits cloze texts keeping the progress of the deletions that stay', async () => {
    const { call, createEntry } = await setup();
    const entry = await createEntry('#scuola/reti');
    const created = cardListSchema.parse(
      (
        await call('POST', '/api/review/cards', {
          entryId: entry.id,
          kind: 'cloze',
          text: '{{c1::IP}} e {{c2::TCP}}',
          extra: '',
        })
      ).json(),
    ).cards;
    const [c1, c2] = created;
    await call('POST', `/api/review/cards/${String(c1?.id)}/answer`, { rating: 4, durationMs: 1 });

    let response = await call('PUT', `/api/review/cards/${String(c2?.id)}`, {
      kind: 'cloze',
      text: '{{c1::IP}} e {{c3::UDP}}',
      extra: 'Trasporto',
    });
    const updated = cardListSchema.parse(response.json()).cards;
    expect(updated.map((card) => card.clozeOrdinal)).toEqual([1, 3]);
    expect(updated[0]).toMatchObject({ id: c1?.id, reps: 1, back: 'Trasporto' });
    expect(updated[1]?.state).toBe('new');

    response = await call('PUT', `/api/review/cards/${String(c1?.id)}`, {
      kind: 'basic',
      front: 'x',
      back: 'y',
    });
    expect(response.statusCode).toBe(400);

    await call('DELETE', `/api/review/cards/${String(c1?.id)}`);
    expect(
      cardListSchema.parse((await call('GET', `/api/review/cards?entryId=${entry.id}`)).json())
        .cards,
    ).toEqual([]);
  });
});

describe('home', () => {
  it('remembers the name to greet with, and that it was declined', async () => {
    const { call } = await setup();
    const name = async () => homeSchema.parse((await call('GET', '/api/home')).json()).userName;
    expect(await name()).toBeNull();
    await call('PUT', '/api/home/name', { name: '  Ada ' });
    expect(await name()).toBe('Ada');
    expect((await call('PUT', '/api/home/name', { name: 'x'.repeat(41) })).statusCode).toBe(400);
    await call('PUT', '/api/home/name', { name: '' });
    expect(await name()).toBe('');
  });

  it('gathers today from every module', async () => {
    const { call, createEntry } = await setup();
    await call('POST', '/api/calendar/events', {
      calendarId: 1,
      title: 'Lezione di reti',
      description: '',
      location: '',
      allDay: false,
      start: '2026-12-02T17:00:00.000Z',
      end: '2026-12-02T19:00:00.000Z',
      rrule: null,
      reminders: [],
    });
    await call('POST', '/api/calendar/events', {
      calendarId: 1,
      title: 'Gita',
      description: '',
      location: '',
      allDay: true,
      start: '2026-12-03',
      end: '2026-12-04',
      rrule: null,
      reminders: [],
    });
    const task = (title: string, dueDate: string | null, dueAt: string | null = null) =>
      call('POST', '/api/tasks', {
        title,
        notes: '',
        dueDate,
        dueAt,
        priority: 0,
        project: null,
        reminders: [],
        parentUid: null,
      });
    await task('Consegna relazione', '2026-11-30');
    await task('Chiama il medico', null, '2026-12-02T08:00:00.000Z');
    await task('Compra il latte', '2026-12-02');
    await task('Ritira il pacco', null, '2026-12-02T16:00:00.000Z');
    await task('Pagare bolletta', '2026-12-03');
    await task('Senza data', null);
    await call('POST', '/api/habits', DAILY);
    await call('POST', '/api/habits', { ...DAILY, name: 'Solo lunedì', weekdays: [1] });
    await createEntry('Un anno fa', 'Appunti', '2025-12-02T18:00:00.000Z');
    await createEntry('Due anni fa', 'Appunti', '2024-12-02T18:00:00.000Z');
    await createEntry('Ieri', 'Appunti', '2026-12-01T18:00:00.000Z');
    const note = await createEntry('#scuola/reti');
    await call('POST', '/api/review/cards', {
      entryId: note.id,
      kind: 'basic',
      front: 'Q',
      back: 'A',
    });

    const home = homeSchema.parse((await call('GET', '/api/home')).json());
    expect(home.date).toBe('2026-12-02');
    expect(home.agenda.today.map((event) => event.title)).toEqual(['Lezione di reti']);
    expect(home.agenda.tomorrow.map((event) => event.title)).toEqual(['Gita']);
    expect(home.tasks.overdue.map((t) => t.title)).toEqual([
      'Consegna relazione',
      'Chiama il medico',
    ]);
    expect(home.tasks.today.map((t) => t.title)).toEqual(['Compra il latte', 'Ritira il pacco']);
    expect(home.tasks.tomorrow.map((t) => t.title)).toEqual(['Pagare bolletta']);
    expect(home.habits.map((habit) => habit.name)).toEqual(['Leggere']);
    expect(home.review).toEqual({ new: 1, learning: 0, review: 0, total: 1 });
    expect(home.onThisDay.map((entry) => [entry.title, entry.yearsAgo])).toEqual([
      ['Un anno fa', 1],
      ['Due anni fa', 2],
    ]);
    expect(home.widgets.map((widget) => widget.id)).toContain('weather');
  });

  it('saves the widget order, normalising it', async () => {
    const { call } = await setup();
    const response = await call('PUT', '/api/home/widgets', {
      widgets: [
        { id: 'markets', visible: false },
        { id: 'capture', visible: true },
        { id: 'markets', visible: true },
      ],
    });
    const { widgets } = homeWidgetsSchema.parse(response.json());
    // The two that open the page go first on a layout that never had them.
    expect(widgets.slice(0, 4)).toEqual([
      { id: 'week', visible: true },
      { id: 'needs', visible: true },
      { id: 'markets', visible: false },
      { id: 'capture', visible: true },
    ]);
    expect(widgets).toHaveLength(HOME_WIDGET_IDS.length);
    const saved = homeWidgetsSchema.parse((await call('GET', '/api/home/widgets')).json());
    expect(saved.widgets).toEqual(widgets);
  });

  it('captures entries, to-do and events from one line', async () => {
    const { call } = await setup();
    let response = await call('POST', '/api/home/capture', { text: 'Ho capito il subnetting' });
    expect(response.statusCode).toBe(201);
    let result = captureResultSchema.parse(response.json());
    expect(result).toMatchObject({
      kind: 'entry',
      message: 'Voce salvata nel diario («Appunti»).',
    });
    const entry = entryDetailSchema.parse(
      (await call('GET', `/api/diary/entries/${result.id}`)).json(),
    );
    expect(entry.body).toBe('Ho capito il subnetting');

    response = await call('POST', '/api/home/capture', { text: 't: domani 18:00 chiama Marco' });
    result = captureResultSchema.parse(response.json());
    expect(result).toMatchObject({
      kind: 'task',
      message: 'To-do aggiunta per domani alle 18:00.',
    });
    const task = (await call('GET', `/api/tasks/${result.id}`)).json<{ dueAt: string }>();
    expect(task.dueAt).toBe('2026-12-03T17:00:00.000Z');

    response = await call('POST', '/api/home/capture', { text: 'e: ven 9-11 verifica di reti' });
    result = captureResultSchema.parse(response.json());
    expect(result.message).toBe('Evento aggiunto in «Scuola» per venerdì 4 dicembre alle 09:00.');
    expect(result.url).toBe('/calendario?data=2026-12-04');
    const event = (await call('GET', `/api/calendar/events/${result.id}`)).json<{
      event: { start: string; end: string };
    }>();
    expect(event.event).toMatchObject({
      start: '2026-12-04T08:00:00.000Z',
      end: '2026-12-04T10:00:00.000Z',
    });

    response = await call('POST', '/api/home/capture', { text: 'e: 31/02 festa' });
    expect(response.statusCode).toBe(400);
    expect(apiErrorSchema.parse(response.json()).error.message).toBe('Data non valida: 31/02.');
  });

  it('shows the weather, the last known one when Open-Meteo is down', async () => {
    const { ctx, call } = await setup();
    ctx.http.json('api.open-meteo.com', {
      current: {
        temperature_2m: 6.4,
        apparent_temperature: 4.1,
        weather_code: 3,
        is_day: 1,
        wind_speed_10m: 7.2,
        precipitation: 0,
      },
      daily: {
        time: ['2026-12-02', '2026-12-03', '2026-12-04'],
        weather_code: [3, 61, 0],
        temperature_2m_max: [9, 8, 10],
        temperature_2m_min: [2, 4, 1],
        precipitation_probability_max: [10, 80, 0],
        sunrise: ['2026-12-02T07:40', '2026-12-03T07:41', '2026-12-04T07:42'],
        sunset: ['2026-12-02T16:42', '2026-12-03T16:42', '2026-12-04T16:42'],
      },
    });
    let weather = weatherSchema.parse((await call('GET', '/api/home/weather')).json());
    expect(weather).toMatchObject({
      location: 'Roma',
      stale: false,
      current: { temperature: 6.4, code: 3, isDay: true },
    });
    expect(weather.days[1]).toMatchObject({
      code: 61,
      precipitationProbability: 80,
      sunrise: '07:41',
    });
    const request = ctx.http.to('api.open-meteo.com')[0];
    expect(request?.url).toContain('latitude=41.9');
    expect(request?.url).toContain('timezone=Europe%2FRome');

    // Cached for 15 minutes.
    await call('GET', '/api/home/weather');
    expect(ctx.http.to('api.open-meteo.com')).toHaveLength(1);

    ctx.clock.advance(16 * 60_000);
    ctx.http.unreachable('api.open-meteo.com');
    weather = weatherSchema.parse((await call('GET', '/api/home/weather')).json());
    expect(weather.stale).toBe(true);
  });

  it('gives hours and ten days for the weather page, from the current hour', async () => {
    const { ctx, call } = await setup();
    const hours = ['2026-12-02', '2026-12-03'].flatMap((date) =>
      Array.from({ length: 24 }, (_, hour) => `${date}T${String(hour).padStart(2, '0')}:00`),
    );
    ctx.http.json('api.open-meteo.com', {
      current: {
        time: '2026-12-02T14:15',
        temperature_2m: 9.1,
        apparent_temperature: 7.6,
        relative_humidity_2m: 81,
        weather_code: 61,
        is_day: 1,
        wind_speed_10m: 12,
        wind_direction_10m: 225,
        wind_gusts_10m: 30.5,
        precipitation: 0.2,
        pressure_msl: 1009.8,
        cloud_cover: 90,
      },
      hourly: {
        time: hours,
        temperature_2m: hours.map((_, index) => index),
        weather_code: hours.map(() => 61),
        precipitation_probability: hours.map(() => 70),
        is_day: hours.map((_, index) => (index % 24 < 17 ? 1 : 0)),
        uv_index: hours.map((_, index) => (index === 14 ? 1.5 : 0)),
        visibility: hours.map((_, index) => (index === 14 ? 8000 : 20_000)),
        dew_point_2m: hours.map(() => 6),
      },
      daily: {
        time: ['2026-12-02', '2026-12-03'],
        weather_code: [61, 3],
        temperature_2m_max: [10, 8],
        temperature_2m_min: [5, 3],
        precipitation_probability_max: [90, 20],
        precipitation_sum: [8.4, null],
        sunrise: ['2026-12-02T07:40', '2026-12-03T07:41'],
        sunset: ['2026-12-02T16:42', '2026-12-03T16:42'],
        uv_index_max: [1.5, 1],
        wind_speed_10m_max: [24, 15],
      },
    });
    const details = weatherDetailsSchema.parse(
      (await call('GET', '/api/home/weather/details')).json(),
    );
    expect(details.current).toMatchObject({
      humidity: 81,
      windDirection: 225,
      uvIndex: 1.5,
      visibility: 8000,
      dewPoint: 6,
    });
    expect(details.hours).toHaveLength(24);
    expect(details.hours[0]).toMatchObject({ time: '2026-12-02T14:00', temperature: 14 });
    expect(details.days[0]).toMatchObject({ precipitationSum: 8.4, sunset: '16:42' });
    expect(details.days[1]?.precipitationSum).toBeNull();
    expect(ctx.http.to('api.open-meteo.com')[0]?.url).toContain('forecast_days=10');
  });

  it('adds cities to the weather and shows on the Home the chosen ones', async () => {
    const { ctx, call } = await setup();
    const result = { id: 1850147, name: 'Tokyo', latitude: 35.69, longitude: 139.69 };
    ctx.http.json('geocoding-api.open-meteo.com', {
      results: [{ ...result, country: 'Giappone', admin1: 'Tokyo' }],
    });
    const search = await call('GET', '/api/home/weather/search?q=tokyo');
    const [tokyo] = weatherCitiesSchema.parse(search.json()).cities;
    expect(tokyo).toMatchObject({ id: '1850147', name: 'Tokyo', region: 'Tokyo, Giappone' });

    expect((await call('POST', '/api/home/weather/places', tokyo)).statusCode).toBe(201);
    expect((await call('POST', '/api/home/weather/places', tokyo)).statusCode).toBe(409);
    const places = async () =>
      weatherPlacesSchema
        .parse((await call('GET', '/api/home/weather/places')).json())
        .places.map((place) => [place.id, place.onHome]);
    expect(await places()).toEqual([
      ['casa', true],
      ['1850147', false],
    ]);

    await call('PUT', '/api/home/weather/places-order', { ids: ['1850147', 'casa', 'altro'] });
    expect((await places()).map(([id]) => id)).toEqual(['1850147', 'casa']);
    await call('PATCH', '/api/home/weather/places/1850147', { onHome: true });
    await call('PATCH', '/api/home/weather/places/casa', { onHome: false });
    ctx.http.json('api.open-meteo.com', {
      current: {
        temperature_2m: 12,
        apparent_temperature: 11,
        weather_code: 0,
        is_day: 1,
        wind_speed_10m: 5,
        precipitation: 0,
      },
      daily: {
        time: ['2026-12-02'],
        weather_code: [0],
        temperature_2m_max: [14],
        temperature_2m_min: [6],
        precipitation_probability_max: [0],
        sunrise: ['2026-12-02T06:32'],
        sunset: ['2026-12-02T16:28'],
      },
    });
    const home = homeWeatherSchema.parse((await call('GET', '/api/home/weather/home')).json());
    expect(home.places).toHaveLength(1);
    expect(home.places[0]?.weather).toMatchObject({ location: 'Tokyo' });
    const request = ctx.http.to('api.open-meteo.com')[0];
    expect(request?.url).toContain('latitude=35.69');
    expect(request?.url).toContain('timezone=auto');

    // The place of .env stays; an unknown city is a 404.
    expect((await call('DELETE', '/api/home/weather/places/casa')).statusCode).toBe(404);
    expect((await call('DELETE', '/api/home/weather/places/1850147')).statusCode).toBe(200);
    expect((await call('GET', '/api/home/weather/details?citta=1850147')).statusCode).toBe(404);
    expect(await places()).toEqual([['casa', false]]);
  });

  it('says the weather is unavailable when it never answered', async () => {
    const { ctx, call } = await setup();
    ctx.http.unreachable('api.open-meteo.com');
    const response = await call('GET', '/api/home/weather');
    expect(response.statusCode).toBe(503);
  });
});

describe('backups', () => {
  it('uploads a compressed, consistent copy to Nextcloud and rotates old ones', async () => {
    const { ctx, call } = await setup();
    await call('POST', '/api/habits', DAILY);
    const response = await call('POST', '/api/system/backups');
    expect(response.statusCode).toBe(201);
    const backup = backupSchema.parse(response.json());
    expect(backup).toMatchObject({
      kind: 'manual',
      status: 'ok',
      fileName: 'qg-2026-12-02-1000-manuale.sqlite.gz',
      error: null,
    });
    const node = ctx.http.nextcloud.files.get(`/QG/Backup/${backup.fileName ?? ''}`);
    if (node?.kind !== 'file') throw new Error('backup not uploaded');
    expect(node.data.length).toBe(backup.sizeBytes);

    // The uploaded file is a working database with the data.
    const dir = tempDir();
    const file = path.join(dir, 'copy.sqlite');
    fs.writeFileSync(file, gunzipSync(node.data));
    const copy = new Database(file, { readonly: true });
    expect(copy.prepare('SELECT name FROM habits').all()).toEqual([{ name: 'Leggere' }]);
    copy.close();

    // Manual backups keep the last 5.
    for (let i = 0; i < 5; i += 1) {
      ctx.clock.advance(60_000);
      await call('POST', '/api/system/backups');
    }
    const files = [...ctx.http.nextcloud.files.keys()].filter((key) =>
      key.startsWith('/QG/Backup/'),
    );
    expect(files).toHaveLength(5);
    expect(files).not.toContain('/QG/Backup/qg-2026-12-02-1000-manuale.sqlite.gz');
    const list = backupListSchema.parse((await call('GET', '/api/system/backups')).json());
    expect(list.backups).toHaveLength(5);
    expect(list.configured).toBe(true);
    expect(list.nextRunAt).toBe('2026-12-03T02:30:00.000Z');
    // Only the latest copy stays in the data folder.
    expect(fs.readdirSync(path.join(ctx.config.dataDir, 'backups'))).toEqual([
      'qg-2026-12-02-1005-manuale.sqlite.gz',
    ]);
  });

  it('records failures and runs the weekly backup on Sunday, catching up missed nights', async () => {
    const { ctx, call } = await setup();
    ctx.http.nextcloud.offline = true;
    const failed = backupSchema.parse((await call('POST', '/api/system/backups')).json());
    expect(failed.status).toBe('failed');
    expect(failed.error).toContain('Nextcloud');
    ctx.http.nextcloud.offline = false;

    // Sunday 6 December, 03:30.
    ctx.clock.current = Date.UTC(2026, 11, 6, 2, 30);
    await ctx.app.qg.backups.nightly();
    let list = backupListSchema.parse((await call('GET', '/api/system/backups')).json());
    expect(list.backups[0]).toMatchObject({ kind: 'weekly', status: 'ok' });

    // Nothing to catch up the same day; two days later (server off) it runs once.
    await ctx.app.qg.backups.catchUp();
    ctx.clock.advance(48 * 3600_000);
    await ctx.app.qg.backups.catchUp();
    await ctx.app.qg.backups.catchUp();
    list = backupListSchema.parse((await call('GET', '/api/system/backups')).json());
    expect(list.backups.map((backup) => backup.kind)).toEqual(['daily', 'weekly', 'manual']);
  });

  it('needs Nextcloud', async () => {
    const { call } = await setup({ withoutNextcloud: true });
    const response = await call('POST', '/api/system/backups');
    expect(response.statusCode).toBe(503);
    const list = backupListSchema.parse((await call('GET', '/api/system/backups')).json());
    expect(list.configured).toBe(false);
  });

  it('restores a backup, keeping the replaced database', async () => {
    const { ctx, call } = await setup();
    await call('POST', '/api/habits', DAILY);
    const backup = backupSchema.parse((await call('POST', '/api/system/backups')).json());
    const node = ctx.http.nextcloud.files.get(`/QG/Backup/${backup.fileName ?? ''}`);
    if (node?.kind !== 'file') throw new Error('backup not uploaded');

    const dir = tempDir();
    const source = path.join(dir, backup.fileName ?? 'backup.sqlite.gz');
    fs.writeFileSync(source, node.data);
    const target = path.join(dir, 'data', 'qg.db');
    fs.mkdirSync(path.dirname(target));
    const other = openDatabase(target);
    other.sqlite.exec('CREATE TABLE something_else (x)');
    other.close();

    const result = await restoreDatabase(source, target, undefined, WEDNESDAY_10);
    expect(result.previousCopy).toBe(`${target}.before-restore-2026-12-02-1000`);
    expect(fs.existsSync(result.previousCopy ?? '')).toBe(true);
    const restored = openDatabase(target);
    expect(restored.sqlite.prepare('SELECT name FROM habits').all()).toEqual([{ name: 'Leggere' }]);

    // A backup from a newer version is refused.
    restored.sqlite
      .prepare('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)')
      .run('future', Date.now());
    restored.close();
    const newer = path.join(dir, 'newer.sqlite');
    fs.copyFileSync(target, newer);
    await expect(restoreDatabase(newer, target)).rejects.toThrow(/versione più recente/);

    const garbage = path.join(dir, 'garbage.sqlite');
    fs.writeFileSync(garbage, 'not a database');
    await expect(restoreDatabase(garbage, target)).rejects.toBeInstanceOf(RestoreError);
  });
});
