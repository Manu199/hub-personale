import { afterEach, describe, expect, it } from 'vitest';
import {
  apiErrorSchema,
  calendarListSchema,
  eventDetailSchema,
  occurrenceListSchema,
  type EventDetail,
  type EventInput,
  type OccurrenceList,
} from '@qg/shared';
import { wallTimeMs } from '../src/modules/calendar/recurrence';
import { CSRF, createTestApp, login, type TestContext } from './helpers';

const contexts: TestContext[] = [];
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.close();
});

const ROME = 'Europe/Rome';
const rome = (date: string, hour: number, minute = 0) =>
  new Date(wallTimeMs(date, hour, minute, ROME)).toISOString();

async function setup(clockStart?: number) {
  const ctx = await createTestApp(clockStart === undefined ? {} : { clockStart });
  contexts.push(ctx);
  const cookies = await login(ctx.app);
  const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
    ctx.app.inject({
      method,
      url,
      cookies,
      ...(method === 'GET' ? {} : { headers: CSRF }),
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
  const calendars = calendarListSchema.parse(
    (await call('GET', '/api/calendar/calendars')).json(),
  ).calendars;
  const school = calendars.find((calendar) => calendar.name === 'Scuola');
  if (!school) throw new Error('seed calendars missing');

  const createEvent = async (overrides: Partial<EventInput> = {}): Promise<EventDetail> => {
    const response = await call('POST', '/api/calendar/events', {
      calendarId: school.id,
      title: 'Lezione serale',
      description: 'Reti, poi sistemi',
      location: 'Aula 3',
      allDay: false,
      start: rome('2026-12-07', 18),
      end: rome('2026-12-07', 22),
      rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
      reminders: [],
      ...overrides,
    });
    if (response.statusCode !== 201) throw new Error(response.body);
    return eventDetailSchema.parse(response.json());
  };
  const occurrences = async (from: string, to: string): Promise<OccurrenceList> => {
    const response = await call('GET', `/api/calendar/occurrences?from=${from}&to=${to}`);
    if (response.statusCode !== 200) throw new Error(response.body);
    return occurrenceListSchema.parse(response.json());
  };
  return { ctx, call, cookies, calendars, school, createEvent, occurrences };
}

describe('recurring events (Phase 3 acceptance)', () => {
  it('a Monday-Friday series shows up in month, week, day and agenda ranges', async () => {
    const { createEvent, occurrences } = await setup();
    const event = await createEvent({ rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;UNTIL=20270611' });
    expect(event.event.rrule).toBe('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;UNTIL=20270611T215959Z');

    // Month (with the grid's leading/trailing days), week, day, agenda: the same engine.
    const month = await occurrences('2026-11-30', '2027-01-11');
    expect(month.events).toHaveLength(25); // 5 weeks of Mon-Fri, starting Mon 7 Dec
    const week = await occurrences('2026-12-07', '2026-12-14');
    expect(week.events.map((item) => item.start)).toEqual([
      rome('2026-12-07', 18),
      rome('2026-12-08', 18),
      rome('2026-12-09', 18),
      rome('2026-12-10', 18),
      rome('2026-12-11', 18),
    ]);
    expect((await occurrences('2026-12-12', '2026-12-14')).events).toHaveLength(0); // weekend
    const day = await occurrences('2026-12-09', '2026-12-10');
    expect(day.events).toEqual([
      expect.objectContaining({
        title: 'Lezione serale',
        location: 'Aula 3',
        recurring: true,
        overridden: false,
        recurrenceId: '2026-12-09T17:00:00.000Z',
      }),
    ]);
    // After the spring DST change (28 March 2027) the lesson is still at 18:00 Italian time.
    const afterChange = await occurrences('2027-03-29', '2027-03-30');
    expect(afterChange.events[0]?.start).toBe('2027-03-29T16:00:00.000Z');
    // The series ends on 11 June 2027 (a Friday, included).
    expect((await occurrences('2027-06-11', '2027-06-12')).events).toHaveLength(1);
    expect((await occurrences('2027-06-14', '2027-06-21')).events).toHaveLength(0);
  });

  it('edits one occurrence, the following ones, or all of them', async () => {
    const { call, createEvent, occurrences, calendars } = await setup();
    const { event } = await createEvent();
    const update = (body: Record<string, unknown>) =>
      call('PUT', `/api/calendar/events/${event.uid}`, {
        calendarId: event.calendarId,
        title: event.title,
        description: event.description,
        location: event.location,
        allDay: false,
        rrule: event.rrule,
        reminders: [],
        ...body,
      });

    // Only Wednesday 9th: moved to 19:00 in another room.
    let response = await update({
      scope: 'this',
      recurrenceId: '2026-12-09T17:00:00.000Z',
      start: rome('2026-12-09', 19),
      end: rome('2026-12-09', 23),
      location: 'Laboratorio',
    });
    expect(response.statusCode).toBe(200);
    let week = await occurrences('2026-12-07', '2026-12-14');
    const wednesday = week.events.find((item) => item.recurrenceId === '2026-12-09T17:00:00.000Z');
    expect(wednesday).toMatchObject({
      start: rome('2026-12-09', 19),
      location: 'Laboratorio',
      overridden: true,
    });
    expect(week.events.filter((item) => item.location === 'Aula 3')).toHaveLength(4);

    // Delete only Thursday 10th.
    response = await call(
      'DELETE',
      `/api/calendar/events/${event.uid}?scope=this&recurrenceId=2026-12-10T17:00:00.000Z`,
    );
    expect(response.statusCode).toBe(200);
    week = await occurrences('2026-12-07', '2026-12-14');
    expect(week.events.map((item) => item.recurrenceId)).not.toContain('2026-12-10T17:00:00.000Z');

    // All of them, edited from Tuesday's occurrence: 18:30 for the whole series. The edited
    // Wednesday keeps its own time; the deleted Thursday stays deleted.
    const detail = eventDetailSchema.parse(
      (await call('GET', `/api/calendar/events/${event.uid}`)).json(),
    );
    response = await update({
      scope: 'all',
      recurrenceId: '2026-12-08T17:00:00.000Z',
      start: rome('2026-12-08', 18, 30),
      end: rome('2026-12-08', 22),
      expectedSequence: detail.event.sequence,
    });
    expect(response.statusCode).toBe(200);
    week = await occurrences('2026-12-07', '2026-12-14');
    expect(week.events.map((item) => [item.start, item.location])).toEqual([
      [rome('2026-12-07', 18, 30), 'Aula 3'],
      [rome('2026-12-08', 18, 30), 'Aula 3'],
      [rome('2026-12-09', 19), 'Laboratorio'],
      [rome('2026-12-11', 18, 30), 'Aula 3'],
    ]);

    // A stale client gets a conflict instead of overwriting.
    response = await update({
      scope: 'all',
      recurrenceId: null,
      start: rome('2026-12-07', 18),
      end: rome('2026-12-07', 22),
      expectedSequence: detail.event.sequence,
    });
    expect(response.statusCode).toBe(409);

    // From Monday 14th on: another calendar and title. A new series starts there.
    const work = calendars.find((calendar) => calendar.name === 'Lavoro');
    response = await update({
      scope: 'following',
      recurrenceId: rome('2026-12-14', 18, 30),
      calendarId: work?.id,
      title: 'Corso aziendale',
      start: rome('2026-12-14', 18, 30),
      end: rome('2026-12-14', 22),
    });
    expect(response.statusCode).toBe(200);
    const tail = eventDetailSchema.parse(response.json());
    expect(tail.event.uid).not.toBe(event.uid);
    const twoWeeks = await occurrences('2026-12-07', '2026-12-21');
    expect(twoWeeks.events.filter((item) => item.title === 'Lezione serale')).toHaveLength(4);
    expect(twoWeeks.events.filter((item) => item.title === 'Corso aziendale')).toHaveLength(5);

    // Delete from Wednesday 16th on: the new series keeps only Monday and Tuesday.
    response = await call(
      'DELETE',
      `/api/calendar/events/${tail.event.uid}?scope=following&recurrenceId=${rome('2026-12-16', 18, 30)}`,
    );
    expect(response.statusCode).toBe(200);
    const later = await occurrences('2026-12-14', '2027-01-31');
    expect(later.events.map((item) => item.start)).toEqual([
      rome('2026-12-14', 18, 30),
      rome('2026-12-15', 18, 30),
    ]);
  });

  it('validates input with Italian messages', async () => {
    const { call, school } = await setup();
    const response = await call('POST', '/api/calendar/events', {
      calendarId: school.id,
      title: ' ',
      description: '',
      location: '',
      allDay: true,
      start: '2026-12-10',
      end: '2026-12-09',
      rrule: 'FREQ=SECONDLY',
      reminders: [],
    });
    expect(response.statusCode).toBe(400);
    const messages = apiErrorSchema.parse(response.json()).error.issues?.map((i) => i.message);
    expect(messages).toEqual(
      expect.arrayContaining(['Dai un titolo all’evento.', 'La fine deve essere dopo l’inizio.']),
    );
    const badRule = await call('POST', '/api/calendar/events', {
      calendarId: school.id,
      title: 'x',
      description: '',
      location: '',
      allDay: true,
      start: '2026-12-10',
      end: '2026-12-11',
      rrule: 'FREQ=SECONDLY',
      reminders: [],
    });
    expect(apiErrorSchema.parse(badRule.json()).error.message).toBe(
      'Regola di ricorrenza non valida.',
    );
  });

  it('keeps deleted events in the trash for 30 days', async () => {
    const { ctx, call, createEvent, occurrences } = await setup();
    const { event } = await createEvent({ rrule: null });
    await call('DELETE', `/api/calendar/events/${event.uid}`);
    expect((await occurrences('2026-12-07', '2026-12-08')).events).toHaveLength(0);
    const trash = (await call('GET', '/api/calendar/trash')).json<{ events: { uid: string }[] }>();
    expect(trash.events.map((item) => item.uid)).toEqual([event.uid]);
    await call('POST', `/api/calendar/events/${event.uid}/restore`);
    expect((await occurrences('2026-12-07', '2026-12-08')).events).toHaveLength(1);

    await call('DELETE', `/api/calendar/events/${event.uid}`);
    ctx.clock.advance(31 * 24 * 3600 * 1000);
    expect(ctx.app.qg.events.purgeExpiredTrash()).toBe(1);
    // (The session expired meanwhile: check the database directly.)
    expect(ctx.app.qg.events.findRow(event.uid)).toBeUndefined();
  });

  it('refuses to delete a calendar with events unless they are moved', async () => {
    const { call, createEvent, school, calendars } = await setup();
    await createEvent();
    let response = await call('DELETE', `/api/calendar/calendars/${String(school.id)}`);
    expect(response.statusCode).toBe(409);
    const personal = calendars.find((calendar) => calendar.name === 'Personale');
    response = await call(
      'DELETE',
      `/api/calendar/calendars/${String(school.id)}?moveTo=${String(personal?.id)}`,
    );
    expect(response.statusCode).toBe(200);
    const list = calendarListSchema.parse((await call('GET', '/api/calendar/calendars')).json());
    expect(list.calendars.find((calendar) => calendar.name === 'Personale')?.eventCount).toBe(1);
  });
});

describe('to-do', () => {
  it('keeps the order chosen by dragging until the day changes', async () => {
    const { call } = await setup();
    const base = {
      notes: '',
      dueDate: '2026-12-10',
      dueAt: null,
      priority: 0,
      project: null,
      reminders: [],
      parentUid: null,
    };
    const create = async (body: Record<string, unknown>) =>
      (await call('POST', '/api/tasks', { ...base, ...body })).json<{
        uid: string;
        subtasks: { uid: string; title: string }[];
      }>();
    const titles = async () =>
      (await call('GET', '/api/tasks'))
        .json<{ tasks: { title: string }[] }>()
        .tasks.map((task) => task.title);
    const one = await create({ title: 'uno' });
    const two = await create({ title: 'due' });
    const three = await create({ title: 'tre' });
    expect(await titles()).toEqual(['uno', 'due', 'tre']);

    const saved = await call('PUT', '/api/tasks/order', { uids: [three.uid, one.uid, two.uid] });
    expect(saved.statusCode).toBe(200);
    expect(await titles()).toEqual(['tre', 'uno', 'due']);

    // Another day: the place among the tasks of the old one is forgotten.
    await call('PUT', `/api/tasks/${three.uid}`, {
      ...base,
      title: 'tre',
      dueDate: '2026-12-11',
      completed: false,
    });
    expect(await titles()).toEqual(['uno', 'due', 'tre']);

    await create({ title: 'a', parentUid: one.uid });
    const parent = await create({ title: 'b', parentUid: one.uid });
    const uids = parent.subtasks.map((subtask) => subtask.uid).reverse();
    await call('PUT', '/api/tasks/order', { uids });
    const read = (await call('GET', `/api/tasks/${one.uid}`)).json<typeof parent>();
    expect(read.subtasks.map((subtask) => subtask.title)).toEqual(['b', 'a']);
  });

  it('manages subtasks, completion, projects and the calendar view', async () => {
    const { call, occurrences } = await setup();
    const create = (body: Record<string, unknown>) =>
      call('POST', '/api/tasks', {
        notes: '',
        dueDate: null,
        dueAt: null,
        priority: 0,
        project: null,
        reminders: [],
        parentUid: null,
        ...body,
      });
    const parent = (
      await create({
        title: 'Preparare la verifica',
        dueDate: '2026-12-10',
        priority: 3,
        project: 'Scuola',
      })
    ).json<{
      uid: string;
    }>();
    const withChild = (
      await create({ title: 'Ripassare il subnetting', parentUid: parent.uid })
    ).json<{ subtasks: { uid: string }[] }>();
    expect(withChild.subtasks).toHaveLength(1);
    // No grandchildren.
    const nested = await create({ title: 'x', parentUid: withChild.subtasks[0]?.uid });
    expect(nested.statusCode).toBe(400);

    await create({ title: 'Senza data' });
    await create({ title: 'Con orario', dueAt: rome('2026-12-09', 18) });
    const open = (await call('GET', '/api/tasks')).json<{ tasks: { title: string }[] }>();
    expect(open.tasks.map((task) => task.title)).toEqual([
      'Con orario',
      'Preparare la verifica',
      'Senza data',
    ]);

    const calendar = await occurrences('2026-12-07', '2026-12-14');
    expect(calendar.tasks.map((task) => [task.title, task.allDay, task.start])).toEqual([
      ['Con orario', false, rome('2026-12-09', 18)],
      ['Preparare la verifica', true, '2026-12-10'],
    ]);

    await call('PUT', `/api/tasks/${parent.uid}/completed`, { completed: true });
    const done = (await call('GET', '/api/tasks?status=done')).json<{
      tasks: { title: string }[];
    }>();
    expect(done.tasks.map((task) => task.title)).toEqual(['Preparare la verifica']);
    const projects = (await call('GET', '/api/tasks/projects')).json<unknown>();
    expect(projects).toEqual({ projects: [{ name: 'Scuola', open: 0 }] });

    // Trash takes the subtasks along and brings them back.
    await call('DELETE', `/api/tasks/${parent.uid}`);
    const trash = (await call('GET', '/api/calendar/trash')).json<{
      tasks: { subtasks: unknown[] }[];
    }>();
    expect(trash.tasks[0]?.subtasks).toHaveLength(1);
    await call('POST', `/api/tasks/${parent.uid}/restore`);
    const restored = (await call('GET', `/api/tasks/${parent.uid}`)).json<{
      subtasks: unknown[];
    }>();
    expect(restored.subtasks).toHaveLength(1);
  });
});

describe('.ics feed', () => {
  it('publishes series with exceptions through a private, revocable URL', async () => {
    const { ctx, call, createEvent } = await setup();
    const { event } = await createEvent({
      description:
        'Una descrizione molto lunga, con virgole; punti e virgola e accenti: è così che si piega una riga oltre i 75 byte',
    });
    await call(
      'DELETE',
      `/api/calendar/events/${event.uid}?scope=this&recurrenceId=2026-12-08T17:00:00.000Z`,
    );
    await call('PUT', `/api/calendar/events/${event.uid}`, {
      ...event,
      scope: 'this',
      recurrenceId: '2026-12-09T17:00:00.000Z',
      start: rome('2026-12-09', 19),
      end: rome('2026-12-09', 23),
    });

    await call('POST', '/api/tasks', {
      title: 'Consegnare la relazione',
      notes: '',
      dueDate: '2026-12-10',
      dueAt: null,
      priority: 0,
      project: null,
      reminders: [],
      parentUid: null,
    });
    const created = await call('POST', '/api/calendar/feeds', {
      name: 'Telefono',
      includeTasks: true,
      hideDetails: false,
      calendarIds: null,
    });
    expect(created.statusCode).toBe(201);
    const { url } = created.json<{ url: string }>();
    expect(url).toMatch(/^http:\/\/localhost:3000\/ics\/[A-Za-z0-9_-]{43}\.ics$/);
    const path = new URL(url).pathname;
    const token = path.slice(5, -4);
    // Only the hash is stored.
    const stored = ctx.database.sqlite.prepare('SELECT token_hash FROM ics_feeds').get() as {
      token_hash: string;
    };
    expect(stored.token_hash).not.toContain(token);

    // No cookie needed: phones cannot send one.
    const feed = await ctx.app.inject({ method: 'GET', url: path });
    expect(feed.statusCode).toBe(200);
    expect(feed.headers['content-type']).toBe('text/calendar; charset=utf-8');
    const body = feed.body;
    expect(body.split('\r\n').every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
    const unfolded = body.replace(/\r\n /g, '');
    expect(unfolded).toContain('BEGIN:VTIMEZONE\r\nTZID:Europe/Rome');
    expect(unfolded).toContain('RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU');
    expect(unfolded).toContain(`UID:${event.uid}@qg`);
    expect(unfolded).toContain('DTSTART;TZID=Europe/Rome:20261207T180000');
    expect(unfolded).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR');
    expect(unfolded).toContain('EXDATE:20261208T170000Z');
    expect(unfolded).toContain('RECURRENCE-ID;TZID=Europe/Rome:20261209T180000');
    expect(unfolded).toContain('DTSTART;TZID=Europe/Rome:20261209T190000');
    expect(unfolded).toContain(
      'DESCRIPTION:Una descrizione molto lunga\\, con virgole\\; punti e virgola e accenti: è così',
    );
    expect(unfolded).toContain('LOCATION:Aula 3');
    expect(unfolded).toContain('SUMMARY:☐ Consegnare la relazione');
    expect(unfolded).toContain('DTSTART;VALUE=DATE:20261210');

    // Hidden details: titles and times only.
    const feedId = created.json<{ feed: { id: number } }>().feed.id;
    await call('PUT', `/api/calendar/feeds/${String(feedId)}`, {
      name: 'Telefono',
      includeTasks: false,
      hideDetails: true,
      calendarIds: null,
    });
    const hidden = (await ctx.app.inject({ method: 'GET', url: path })).body;
    expect(hidden).not.toContain('DESCRIPTION');
    expect(hidden).not.toContain('Aula 3');
    expect(hidden).toContain('SUMMARY:Lezione serale');

    // A new address kills the old one; revoking kills the feed.
    const regenerated = await call('POST', `/api/calendar/feeds/${String(feedId)}/regenerate`);
    const newPath = new URL(regenerated.json<{ url: string }>().url).pathname;
    expect((await ctx.app.inject({ method: 'GET', url: path })).statusCode).toBe(404);
    expect((await ctx.app.inject({ method: 'GET', url: newPath })).statusCode).toBe(200);
    await call('DELETE', `/api/calendar/feeds/${String(feedId)}`);
    expect((await ctx.app.inject({ method: 'GET', url: newPath })).statusCode).toBe(404);
  });
});

describe('reminders and notifications', () => {
  const PUSH_ENDPOINT = 'https://push.example.net/send/abc123';
  const SUBSCRIPTION = {
    endpoint: PUSH_ENDPOINT,
    keys: {
      p256dh:
        'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
      auth: 'tBHItJI5svbpez7KI4CCXg',
    },
  };

  it('sends a reminder through Web Push and ntfy at the right time, once', async () => {
    // Monday 7 December 2026, 17:00 in Italy.
    const { ctx, call, createEvent } = await setup(wallTimeMs('2026-12-07', 17, 0, ROME));
    expect((await call('POST', '/api/notifications/subscriptions', SUBSCRIPTION)).statusCode).toBe(
      200,
    );
    await call('PUT', '/api/notifications/settings', {
      ntfy: {
        enabled: true,
        serverUrl: 'https://ntfy.example.org/',
        topic: 'qg-test',
        token: 'tk_segreto',
      },
      alerts: { newDevice: false, bruteForce: true },
    });
    const settings = (await call('GET', '/api/notifications/settings')).json<unknown>();
    expect(settings).toMatchObject({
      ntfy: { hasToken: true, serverUrl: 'https://ntfy.example.org' },
    });
    expect(JSON.stringify(settings)).not.toContain('tk_segreto');

    await createEvent({ reminders: [10] }); // lessons at 18:00, reminder at 17:50
    const { reminders } = ctx.app.qg;
    expect(await reminders.dispatchDue()).toBe(0);

    ctx.clock.advance(50 * 60_000); // 17:50
    expect(await reminders.dispatchDue()).toBe(1);
    const push = ctx.http.to('push.example.net');
    expect(push).toHaveLength(1);
    expect(push[0]?.headers).toMatchObject({ 'content-encoding': 'aes128gcm', ttl: '21600' });
    expect(push[0]?.headers.authorization).toMatch(/^vapid t=.+, k=.+$/);
    const ntfy = ctx.http.to('ntfy.example.org');
    expect(ntfy).toHaveLength(1);
    expect(ntfy[0]?.headers.authorization).toBe('Bearer tk_segreto');
    expect(JSON.parse(String(ntfy[0]?.body))).toMatchObject({
      topic: 'qg-test',
      title: 'Lezione serale',
      message: 'Oggi alle 18:00 · Aula 3',
      click: 'http://localhost:3000/calendario?data=2026-12-07',
    });

    // Not twice, also after a re-plan (the queue is idempotent).
    reminders.planAll();
    expect(await reminders.dispatchDue()).toBe(0);
    expect(ctx.http.requests).toHaveLength(2);
  });

  it('re-plans on change, skips deleted items and does not send stale reminders', async () => {
    const { ctx, call, createEvent } = await setup(wallTimeMs('2026-12-07', 9, 0, ROME));
    await call('POST', '/api/notifications/subscriptions', SUBSCRIPTION);
    const { event } = await createEvent({ rrule: null, reminders: [30] });
    const { reminders } = ctx.app.qg;
    // Moved to 20:00: the 17:30 reminder is replaced by a 19:30 one.
    await call('PUT', `/api/calendar/events/${event.uid}`, {
      ...event,
      scope: 'all',
      recurrenceId: null,
      start: rome('2026-12-07', 20),
      end: rome('2026-12-07', 21),
    });
    ctx.clock.advance(8.5 * 3600_000); // 17:30
    expect(await reminders.dispatchDue()).toBe(0);
    ctx.clock.advance(2 * 3600_000); // 19:30
    expect(await reminders.dispatchDue()).toBe(1);
    expect(ctx.http.requests).toHaveLength(1);

    // A task reminder whose task gets completed is cancelled.
    const task = (
      await call('POST', '/api/tasks', {
        title: 'Consegnare la relazione',
        notes: '',
        dueDate: null,
        dueAt: rome('2026-12-07', 22),
        priority: 2,
        project: null,
        reminders: [60],
        parentUid: null,
      })
    ).json<{ uid: string }>();
    await call('PUT', `/api/tasks/${task.uid}/completed`, { completed: true });
    ctx.clock.advance(1.5 * 3600_000); // 21:00
    expect(await reminders.dispatchDue()).toBe(0);

    // Down for two hours: a reminder that is more than an hour late is dropped, not sent.
    await createEvent({
      rrule: null,
      start: rome('2026-12-08', 9),
      end: rome('2026-12-08', 10),
      reminders: [0],
    });
    ctx.clock.advance(14 * 3600_000); // 11:00 on the 8th
    expect(await reminders.dispatchDue()).toBe(1);
    expect(ctx.http.requests).toHaveLength(1);
    const outcomes = ctx.database.sqlite
      .prepare('SELECT outcome FROM reminder_queue ORDER BY fire_at')
      .all() as { outcome: string | null }[];
    expect(outcomes.map((row) => row.outcome)).toEqual(['sent', 'missed']);
  });

  it('forgets subscriptions the push service says are gone', async () => {
    const { ctx, call } = await setup();
    await call('POST', '/api/notifications/subscriptions', SUBSCRIPTION);
    ctx.http.respond('push.example.net', 410);
    const result = (await call('POST', '/api/notifications/test')).json<unknown>();
    expect(result).toEqual({ push: { sent: 0, failed: 1 }, ntfy: 'disabled', error: null });
    const devices = (await call('GET', '/api/notifications/devices')).json<{
      devices: unknown[];
    }>();
    expect(devices.devices).toHaveLength(0);
  });

  it('keeps devices and reminders through an internet outage', async () => {
    const { ctx, call } = await setup();
    await call('POST', '/api/notifications/subscriptions', SUBSCRIPTION);
    const due = ctx.clock.now() + 30 * 60_000;
    const created = await call('POST', '/api/tasks', {
      title: 'Medico',
      notes: '',
      dueDate: null,
      dueAt: new Date(due).toISOString(),
      priority: 0,
      project: null,
      reminders: [10],
      parentUid: null,
    });
    expect(created.statusCode).toBe(201);
    ctx.app.qg.reminders.planAll();
    ctx.clock.current = due - 10 * 60_000;
    ctx.http.unreachable('push.example.net');
    // Twenty minutes offline, checked every 15 seconds: at first often, then once a minute.
    for (let i = 0; i < 80; i += 1) {
      await ctx.app.qg.reminders.dispatchDue();
      ctx.clock.advance(15_000);
    }
    const tried = ctx.http.to('push.example.net').length;
    expect(tried).toBeGreaterThan(10);
    expect(tried).toBeLessThan(30);
    expect(ctx.app.qg.notifications.hasChannels()).toBe(true);

    ctx.http.reachable('push.example.net');
    ctx.clock.advance(60_000);
    await ctx.app.qg.reminders.dispatchDue();
    await ctx.app.qg.reminders.dispatchDue();
    expect(ctx.http.to('push.example.net')).toHaveLength(tried + 1);
  });

  it('alerts on a login from a new browser, not from a known one', async () => {
    const { ctx, call } = await setup();
    await call('POST', '/api/notifications/subscriptions', SUBSCRIPTION);
    // The setup login happened before any channel existed. A second login without the cookie
    // is a new browser.
    const first = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: {
        ...CSRF,
        'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Safari/604.1',
      },
      payload: { password: 'qg-test-password-2026', remember: false },
    });
    expect(first.statusCode).toBe(200);
    await new Promise((resolve) => setImmediate(resolve));
    expect(ctx.http.to('push.example.net')).toHaveLength(1);
    const device = first.cookies.find((cookie) => cookie.name === 'qg_device');
    expect(device?.httpOnly).toBe(true);

    const again = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { ...CSRF, 'user-agent': 'vitest' },
      cookies: { qg_device: device?.value ?? '' },
      payload: { password: 'qg-test-password-2026', remember: false },
    });
    expect(again.statusCode).toBe(200);
    await new Promise((resolve) => setImmediate(resolve));
    expect(ctx.http.to('push.example.net')).toHaveLength(1);
  });
});
