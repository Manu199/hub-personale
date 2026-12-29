import { afterEach, describe, expect, it } from 'vitest';
import {
  apiErrorSchema,
  briefingPreviewSchema,
  briefingStateSchema,
  workMonthSchema,
  workStatusSchema,
  workSummarySchema,
} from '@qg/shared';
import { fromRomeWallTime } from '../src/lib/time';
import { normalizeClock, parseDuration } from '../src/integrations/work-hours/client';
import { FAKE_WORK_HOURS } from './fake-work-hours';
import { CSRF, createTestApp, login, type TestAppOptions, type TestContext } from './helpers';

const contexts: TestContext[] = [];
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.close();
});

async function setup(options: TestAppOptions = { withWorkHours: true }) {
  const ctx = await createTestApp(options);
  contexts.push(ctx);
  const cookies = await login(ctx.app, { remember: true });
  const call = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown) =>
    ctx.app.inject({
      method,
      url,
      cookies,
      headers: method === 'GET' ? {} : CSRF,
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
  return { ctx, call };
}

const SUBSCRIPTION = {
  endpoint: 'https://push.example.net/sub/abc',
  keys: {
    p256dh:
      'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
    auth: 'tBHItJI5svbpez7KI4CCXg',
  },
};

const WEATHER = {
  current: {
    temperature_2m: 6.4,
    apparent_temperature: 4.1,
    weather_code: 3,
    is_day: 1,
    wind_speed_10m: 7.2,
    precipitation: 0,
  },
  daily: {
    time: ['2026-12-07', '2026-12-08', '2026-12-09'],
    weather_code: [61, 3, 0],
    temperature_2m_max: [9.4, 8, 10],
    temperature_2m_min: [2.2, 4, 1],
    precipitation_probability_max: [70, 10, 0],
    sunrise: [null, null, null],
    sunset: [null, null, null],
  },
};

describe('work hours sheet parsing', () => {
  it('reads durations and clock times the way the sheet shows them', () => {
    expect(parseDuration('8:00')).toBe(480);
    expect(parseDuration('7:59:59')).toBe(480);
    expect(parseDuration('120:30')).toBe(7230);
    expect(parseDuration('')).toBeNull();
    expect(parseDuration('ferie')).toBeNull();
    expect(normalizeClock('6.00.00')).toBe('6:00');
    expect(normalizeClock('14.00')).toBe('14:00');
    expect(normalizeClock('06:30')).toBe('6:30');
    expect(normalizeClock('')).toBeNull();
  });
});

describe('work hours', () => {
  it('explains when the sheet is not connected', async () => {
    const { call } = await setup({});
    expect(workStatusSchema.parse((await call('GET', '/api/work/status')).json())).toEqual({
      configured: false,
      years: [],
    });
    const summary = await call('GET', '/api/work/summary');
    expect(summary.statusCode).toBe(503);
    expect(apiErrorSchema.parse(summary.json()).error.code).toBe('WORK_NOT_CONFIGURED');
  });

  it('shows a month as the sheet computes it, with the read-only secret', async () => {
    const { ctx, call } = await setup();
    const sheet = ctx.http.workHours;
    sheet.worked('2026-11', [2, 3, 4]);
    sheet.months.get('2026-11')?.push({ day: 7, start: '7:00', end: '10.30.00', hours: '3:29:59' });
    sheet.monthTotals.set('2026-11', '27:30');

    expect(workStatusSchema.parse((await call('GET', '/api/work/status')).json())).toEqual({
      configured: true,
      years: [2026],
    });
    const month = workMonthSchema.parse((await call('GET', '/api/work/months/2026-11')).json());
    expect(month).toMatchObject({
      month: '2026-11',
      exists: true,
      totalMinutes: 27 * 60 + 30,
      daysWorked: 4,
      sheetUrl: `https://docs.google.com/spreadsheets/d/${FAKE_WORK_HOURS.documentId}/edit`,
      stale: false,
    });
    expect(month.days).toHaveLength(30);
    expect(month.days[1]).toEqual({
      date: '2026-11-02',
      start: '6:00',
      end: '14:00',
      minutes: 480,
    });
    expect(month.days[6]).toEqual({
      date: '2026-11-07',
      start: '7:00',
      end: '10:30',
      minutes: 210,
    });
    expect(month.days[0]).toEqual({ date: '2026-11-01', start: null, end: null, minutes: null });
    expect(month.totals.map((total) => total.cell)).toEqual([
      'G16',
      'G18',
      'G19',
      'G20',
      'G21',
      'G23',
    ]);
    // 27.5 hours × 10.154, and 80% of it: not the 1,305 € of the whole month.
    expect(month.pay).toEqual({ grossCents: 27924, netCents: 22339 });
    expect(sheet.requests.at(-1)).toEqual({
      azione: 'riepilogo',
      segreto: FAKE_WORK_HOURS.secret,
      documentId: FAKE_WORK_HOURS.documentId,
      foglio: 'Novembre',
    });

    // A month without its sheet, and a year without its document.
    const may = workMonthSchema.parse((await call('GET', '/api/work/months/2026-05')).json());
    expect(may).toMatchObject({ exists: false, totalMinutes: 0, daysWorked: 0 });
    const missing = await call('GET', '/api/work/months/2025-12');
    expect(missing.statusCode).toBe(404);
    expect(apiErrorSchema.parse(missing.json()).error.message).toContain('WORK_HOURS_DOCUMENTS');
    expect((await call('GET', '/api/work/months/2026-13')).statusCode).toBe(400);
  });

  it('asks Google at most every 15 minutes and serves the saved copy when it is down', async () => {
    const { ctx, call } = await setup();
    const sheet = ctx.http.workHours;
    sheet.worked('2026-12', [1]);
    await call('GET', '/api/work/months/2026-12');
    await call('GET', '/api/work/months/2026-12');
    expect(sheet.requests).toHaveLength(1);

    sheet.worked('2026-12', [1, 2]);
    // «Aggiorna» skips the cache.
    let month = workMonthSchema.parse(
      (await call('GET', '/api/work/months/2026-12?refresh=1')).json(),
    );
    expect(month.daysWorked).toBe(2);
    expect(sheet.requests).toHaveLength(2);

    sheet.offline = true;
    ctx.clock.advance(16 * 60_000);
    month = workMonthSchema.parse((await call('GET', '/api/work/months/2026-12')).json());
    expect(month).toMatchObject({ daysWorked: 2, stale: true });

    // Never read before and Google down: a clear error.
    const november = await call('GET', '/api/work/months/2026-11');
    expect(november.statusCode).toBe(502);
    expect(apiErrorSchema.parse(november.json()).error).toMatchObject({
      code: 'WORK_OFFLINE',
      message: 'Il foglio «Work hours» non risponde.',
    });
  });

  it('explains a secret the script refuses', async () => {
    const { call } = await setup({
      withWorkHours: true,
      env: { WORK_HOURS_SECRET: 'x'.repeat(40) },
    });
    const refused = await call('GET', '/api/work/months/2026-12');
    expect(refused.statusCode).toBe(502);
    expect(apiErrorSchema.parse(refused.json()).error.message).toContain('SEGRETO_LETTURA');
  });

  it('sums up this month, yesterday and last month so far', async () => {
    const { ctx, call } = await setup({
      withWorkHours: true,
      clockStart: fromRomeWallTime('2026-12-04', 18, 0),
    });
    ctx.http.workHours.worked('2026-12', [1, 2, 3]);
    ctx.http.workHours.worked('2026-11', [2, 3, 4, 5]);
    const summary = workSummarySchema.parse((await call('GET', '/api/work/summary')).json());
    expect(summary).toMatchObject({
      month: '2026-12',
      totalMinutes: 24 * 60,
      daysWorked: 3,
      yesterday: { date: '2026-12-03', minutes: 480 },
      // 2, 3 and 4 November: up to the 4th.
      previousToDateMinutes: 24 * 60,
      stale: false,
    });
    // Monday 30 November to Friday 4 December; the 23rd to the 27th had no hours.
    expect(summary.week).toMatchObject({ minutes: 24 * 60, previousToDateMinutes: 0 });
    expect(summary.week.days.map((day) => day.date.slice(5))).toEqual([
      '11-30',
      '12-01',
      '12-02',
      '12-03',
      '12-04',
      '12-05',
      '12-06',
    ]);
    expect(summary.week.days[1]).toEqual({
      date: '2026-12-01',
      minutes: 480,
      previousMinutes: 0,
    });

    // On the 1st, yesterday is in the previous month.
    ctx.clock.current = fromRomeWallTime('2026-12-01', 8, 0);
    ctx.http.workHours.worked('2026-11', [30]);
    await call('GET', '/api/work/months/2026-11?refresh=1');
    const first = workSummarySchema.parse((await call('GET', '/api/work/summary')).json());
    expect(first.yesterday).toEqual({ date: '2026-11-30', minutes: 480 });
  });
});

describe('morning summary', () => {
  /** Monday 7 December 2026, 07:00 in Italy, with a push device and work, weather, a habit. */
  async function morning() {
    const { ctx, call } = await setup({
      withWorkHours: true,
      clockStart: fromRomeWallTime('2026-12-07', 7, 0),
    });
    ctx.http.json('api.open-meteo.com', WEATHER);
    ctx.http.workHours.worked('2026-12', [1, 2, 3, 4]);
    ctx.http.workHours.worked('2026-11', [2]);
    expect((await call('POST', '/api/notifications/subscriptions', SUBSCRIPTION)).statusCode).toBe(
      200,
    );
    const habit = await call('POST', '/api/habits', {
      name: 'Corsa',
      icon: '🏃',
      color: '#16a34a',
      frequency: 'daily',
      target: 1,
      weekdays: [1, 2, 3, 4, 5, 6, 7],
    });
    expect(habit.statusCode).toBe(201);
    return { ctx, call };
  }

  it('builds a short text, one line per section, leaving out the empty ones', async () => {
    const { call } = await morning();
    const preview = briefingPreviewSchema.parse(
      (await call('GET', '/api/briefing/preview')).json(),
    );
    expect(preview.title).toBe('Buongiorno! Lunedì 7 dicembre');
    expect(preview.lines.map((line) => line.section)).toEqual(['weather', 'habits', 'work']);
    expect(preview.lines[0]?.text).toMatch(/: 2–9 °C, pioggia 70%$/);
    expect(preview.lines[1]?.text).toBe('🔁 Abitudini da segnare: Corsa');
    expect(preview.lines[2]?.text).toBe('💼 Lavoro: ieri riposo · dicembre 32:00 h (4 giorni)');
    expect(preview.body).toBe(preview.lines.map((line) => line.text).join('\n'));

    // Sections turned off are left out.
    const state = briefingStateSchema.parse(
      (
        await call('PUT', '/api/briefing', {
          enabled: true,
          time: '07:30',
          days: [7, 1],
          sections: ['work'],
        })
      ).json(),
    );
    expect(state.settings.days).toEqual([1, 7]);
    const only = briefingPreviewSchema.parse((await call('GET', '/api/briefing/preview')).json());
    expect(only.lines.map((line) => line.section)).toEqual(['work']);
  });

  it('goes out once at the chosen time, late only until 11:00', async () => {
    const { ctx, call } = await morning();
    const { briefing } = ctx.app.qg;
    expect(await briefing.tick()).toBe(false); // 07:00, due at 07:30
    ctx.clock.current = fromRomeWallTime('2026-12-07', 7, 30);
    expect(await briefing.tick()).toBe(true);
    const push = ctx.http.to('push.example.net');
    expect(push).toHaveLength(1);
    expect(await briefing.tick()).toBe(false); // never twice a day
    expect(briefingStateSchema.parse((await call('GET', '/api/briefing')).json())).toMatchObject({
      lastSentDate: '2026-12-07',
      hasChannels: true,
    });

    // Tuesday: the server comes back at 10:59 (still sent), Wednesday at 11:00 (too late).
    ctx.clock.current = fromRomeWallTime('2026-12-08', 10, 59);
    expect(await briefing.tick()).toBe(true);
    ctx.clock.current = fromRomeWallTime('2026-12-09', 11, 0);
    expect(await briefing.tick()).toBe(false);

    // Weekdays and the switch are respected.
    await call('PUT', '/api/briefing', {
      enabled: true,
      time: '07:30',
      days: [1, 2, 3, 4, 5],
      sections: ['work'],
    });
    ctx.clock.current = fromRomeWallTime('2026-12-12', 8, 0); // Saturday
    expect(await briefing.tick()).toBe(false);
    await call('PUT', '/api/briefing', {
      enabled: false,
      time: '07:30',
      days: [1, 2, 3, 4, 5, 6, 7],
      sections: ['work'],
    });
    expect(await briefing.tick()).toBe(false);
    expect(ctx.http.to('push.example.net')).toHaveLength(2);
  });

  it('waits an hour after a time later than 11:00, and needs a channel', async () => {
    const { ctx, call } = await setup({ clockStart: fromRomeWallTime('2026-12-07', 13, 30) });
    await call('PUT', '/api/briefing', {
      enabled: true,
      time: '13:00',
      days: [1, 2, 3, 4, 5, 6, 7],
      sections: ['review'],
    });
    const { briefing } = ctx.app.qg;
    expect(await briefing.tick()).toBe(false); // no device, no ntfy
    await call('POST', '/api/notifications/subscriptions', SUBSCRIPTION);
    expect(await briefing.tick()).toBe(true);
    ctx.clock.current = fromRomeWallTime('2026-12-08', 14, 0);
    expect(await briefing.tick()).toBe(false);
  });

  it('sends a test on request and refuses bad settings', async () => {
    const { ctx, call } = await morning();
    const result = await call('POST', '/api/briefing/test', {});
    expect(result.statusCode).toBe(200);
    expect(result.json()).toMatchObject({ delivery: { push: { sent: 1, failed: 0 } } });
    // A test does not count as today's summary.
    expect(
      briefingStateSchema.parse((await call('GET', '/api/briefing')).json()).lastSentDate,
    ).toBeNull();
    expect(ctx.http.to('push.example.net')).toHaveLength(1);

    const bad = await call('PUT', '/api/briefing', {
      enabled: true,
      time: '25:00',
      days: [1, 1],
      sections: ['work'],
    });
    expect(bad.statusCode).toBe(400);
  });
});
