import { afterEach, describe, expect, it } from 'vitest';
import {
  calendarListSchema,
  occurrenceListSchema,
  timetableResponseSchema,
  type TimetableInput,
} from '@qg/shared';
import { wallTimeMs } from '../src/modules/calendar/recurrence';
import { CSRF, createTestApp, login, type TestContext } from './helpers';

const contexts: TestContext[] = [];
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.close();
});

const rome = (date: string, hour: number, minute = 0) =>
  new Date(wallTimeMs(date, hour, minute, 'Europe/Rome')).toISOString();

async function setup() {
  const ctx = await createTestApp({ clockStart: Date.parse('2026-09-01T08:00:00Z') });
  contexts.push(ctx);
  const cookies = await login(ctx.app);
  const call = async (method: 'GET' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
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
  const lessons = async (from: string, to: string) =>
    occurrenceListSchema.parse(
      (await call('GET', `/api/calendar/occurrences?from=${from}&to=${to}`)).json(),
    ).events;
  return { ctx, call, school, lessons };
}

function timetable(calendarId: number, patch: Partial<TimetableInput> = {}): TimetableInput {
  return {
    calendarId,
    startDate: '2026-09-14',
    endDate: '2027-06-09',
    nationalHolidays: true,
    breaks: [{ name: 'Vacanze di Natale', from: '2026-12-23', to: '2027-01-06' }],
    slots: [
      {
        id: 'mo-1',
        weekday: 'MO',
        start: '08:00',
        end: '09:00',
        title: 'Matematica',
        location: '',
      },
      { id: 'tu-1', weekday: 'TU', start: '10:00', end: '11:00', title: 'Storia', location: 'B2' },
    ],
    ...patch,
  };
}

describe('school timetable', () => {
  it('creates weekly lessons for the school year without holidays and breaks', async () => {
    const { call, school, lessons } = await setup();
    const saved = await call('PUT', '/api/calendar/timetable', timetable(school.id));
    expect(saved.statusCode).toBe(200);
    expect(timetableResponseSchema.parse(saved.json()).timetable?.slots).toHaveLength(2);

    const september = await lessons('2026-09-14', '2026-09-21');
    expect(september.map((item) => [item.title, item.start])).toEqual([
      ['Matematica', rome('2026-09-14', 8)],
      ['Storia', rome('2026-09-15', 10)],
    ]);
    // 8 December (Immacolata, a Tuesday) and the Christmas break have no lessons.
    expect(await lessons('2026-12-07', '2026-12-10')).toHaveLength(1);
    expect(await lessons('2026-12-23', '2027-01-07')).toHaveLength(0);
    // Easter Monday 2027 (29 March).
    expect((await lessons('2027-03-29', '2027-03-30')).length).toBe(0);
    // Nothing after the last day.
    expect(await lessons('2027-06-10', '2027-06-30')).toHaveLength(0);
  });

  it('saving again updates the same events and keeps single edits', async () => {
    const { call, school, lessons } = await setup();
    await call('PUT', '/api/calendar/timetable', timetable(school.id));
    const [first] = await lessons('2026-10-05', '2026-10-06');
    if (!first) throw new Error('lesson missing');
    // The user removes one lesson by hand.
    const removed = await call(
      'DELETE',
      `/api/calendar/events/${first.uid}?scope=this&recurrenceId=${encodeURIComponent(first.recurrenceId ?? '')}`,
    );
    expect(removed.statusCode).toBe(200);

    // The Christmas break is shorter now, and Storia moves room.
    await call(
      'PUT',
      '/api/calendar/timetable',
      timetable(school.id, {
        breaks: [{ name: 'Vacanze di Natale', from: '2026-12-24', to: '2027-01-06' }],
        slots: [
          {
            id: 'mo-1',
            weekday: 'MO',
            start: '08:00',
            end: '09:00',
            title: 'Matematica',
            location: '',
          },
          {
            id: 'tu-1',
            weekday: 'TU',
            start: '10:00',
            end: '11:00',
            title: 'Storia',
            location: 'C1',
          },
        ],
      }),
    );
    expect(await lessons('2026-10-05', '2026-10-06')).toHaveLength(0);
    const december = await lessons('2026-12-21', '2026-12-24');
    expect(december.map((item) => item.title)).toEqual(['Matematica', 'Storia']);
    expect(december[1]?.location).toBe('C1');
    expect(december[0]?.uid).toBe(first.uid);
  });

  it('removing a lesson or the whole timetable moves the events to the trash', async () => {
    const { call, school, lessons } = await setup();
    await call('PUT', '/api/calendar/timetable', timetable(school.id));
    const only = timetable(school.id);
    await call('PUT', '/api/calendar/timetable', { ...only, slots: only.slots.slice(0, 1) });
    expect((await lessons('2026-09-14', '2026-09-21')).map((item) => item.title)).toEqual([
      'Matematica',
    ]);

    expect((await call('DELETE', '/api/calendar/timetable')).statusCode).toBe(200);
    expect(await lessons('2026-09-14', '2026-09-21')).toHaveLength(0);
    expect(
      timetableResponseSchema.parse((await call('GET', '/api/calendar/timetable')).json()),
    ).toEqual({ timetable: null });
  });

  it('refuses a year that ends before it starts', async () => {
    const { call, school } = await setup();
    const response = await call(
      'PUT',
      '/api/calendar/timetable',
      timetable(school.id, { startDate: '2027-06-09', endDate: '2026-09-14' }),
    );
    expect(response.statusCode).toBe(400);
  });
});
