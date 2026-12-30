import { afterEach, describe, expect, it } from 'vitest';
import {
  homeProfileLinkSchema,
  homeProfilesSchema,
  homeSchema,
  screenCalendarSchema,
  screenSchema,
  type HomeWidgetId,
} from '@qg/shared';
import { CSRF, createTestApp, login, type TestContext } from './helpers';

/** What a line has when nothing else is said. */
const PLAIN = { label: null, value: null, tone: 'normal', detail: null, status: null };

const contexts: TestContext[] = [];
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.close();
});

async function setup() {
  const ctx = await createTestApp({ clockStart: Date.UTC(2026, 11, 2, 9) });
  contexts.push(ctx);
  const cookies = await login(ctx.app, { remember: true });
  const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
    ctx.app.inject({
      method,
      url,
      cookies,
      headers: method === 'GET' ? {} : CSRF,
      ...(payload ? { payload } : {}),
    });
  /** As the screen asks: no cookies, only the link's secret. */
  const screen = (secret: string, url = '/api/screen') =>
    ctx.app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${secret}` } });
  const create = async (name: string) => {
    const response = await call('POST', '/api/home/profiles', { name });
    const profile = homeProfilesSchema.parse(response.json()).profiles.at(-1);
    if (!profile) throw new Error('no profile');
    return profile;
  };
  return { ctx, call, screen, create };
}

describe('home profiles', () => {
  it('keeps a layout per profile, apart from the main one', async () => {
    const { call, create } = await setup();
    const pc = await create('PC');
    const widgets = pc.widgets.map((widget) => ({ ...widget, visible: widget.id === 'agenda' }));
    await call('PATCH', `/api/home/profiles/${pc.id}`, { name: 'Computer', widgets });
    const home = homeSchema.parse((await call('GET', '/api/home')).json());
    expect(home.profiles).toEqual([{ id: pc.id, name: 'Computer', widgets, hasLink: false }]);
    expect(home.widgets.every((widget) => widget.visible)).toBe(true);

    expect((await call('POST', '/api/home/profiles', { name: '  ' })).statusCode).toBe(400);
    expect((await call('PATCH', '/api/home/profiles/nope', { name: 'X' })).statusCode).toBe(404);
    const left = await call('DELETE', `/api/home/profiles/${pc.id}`);
    expect(homeProfilesSchema.parse(left.json()).profiles).toEqual([]);
  });
});

describe('screen link', () => {
  it('shows only the chosen boxes, never money by default nor the diary', async () => {
    const { call, screen, create } = await setup();
    await call('POST', '/api/home/capture', { text: 'e: oggi 18-19 Palestra' });
    await call('POST', '/api/home/capture', { text: 't: domani Comprare il latte' });
    await call('POST', '/api/home/capture', { text: 's: 4,50 caffè' });
    const profile = await create('Schermo');
    const link = homeProfileLinkSchema.parse(
      (await call('POST', `/api/home/profiles/${profile.id}/link`)).json(),
    );
    const visible = (id: HomeWidgetId) =>
      link.profiles[0]?.widgets.find((widget) => widget.id === id)?.visible;
    expect([visible('expenses'), visible('wallet'), visible('work')]).toEqual([
      false,
      false,
      false,
    ]);
    // The secret is not stored nor returned again.
    expect((await call('GET', '/api/home')).body).not.toContain(link.secret);

    const response = await screen(link.secret);
    expect(response.statusCode).toBe(200);
    const data = screenSchema.parse(response.json());
    const ids = data.cards.map((card) => card.id);
    for (const hidden of ['capture', 'onThisDay', 'calendar', 'expenses', 'wallet', 'work']) {
      expect(ids).not.toContain(hidden);
    }
    expect(data.cards.find((card) => card.id === 'agenda')?.lines).toEqual([
      { ...PLAIN, label: 'Oggi 18:00', text: 'Palestra' },
    ]);
    expect(data.cards.find((card) => card.id === 'tasks')?.lines).toEqual([
      { ...PLAIN, label: 'Domani', text: 'Comprare il latte', tone: 'muted' },
    ]);

    const curiosities = data.cards.find((card) => card.id === 'curiosities')?.lines ?? [];
    expect(curiosities).toHaveLength(5);
    // The phone's widget also shows the explanation of the fact and the examples.
    expect(curiosities.every((item) => item.detail)).toBe(true);

    // The owner can add the expenses on purpose.
    const widgets = profile.widgets.map((widget) => ({
      ...widget,
      visible: widget.id === 'expenses' || widget.id === 'onThisDay',
    }));
    await call('PATCH', `/api/home/profiles/${profile.id}`, { widgets });
    const chosen = screenSchema.parse((await screen(link.secret)).json());
    expect(chosen.weather).toBeNull();
    expect(chosen.cards.map((card) => card.id)).toEqual(['expenses']);
    expect(chosen.cards[0]?.lines[0]?.value).toMatch(/4,50/);
  });

  it('sums up the week and what waits, only from the boxes the screen shows', async () => {
    const { ctx, call, screen, create } = await setup();
    await call('POST', '/api/home/capture', { text: 't: oggi Pagare la bolletta' });
    await call('POST', '/api/home/capture', { text: 's: 4,50 caffè' });
    await call('POST', '/api/homelab/services', { name: 'File', url: 'https://file.lan' });
    ctx.checker.set('https://file.lan', { ok: false, error: 'HTTP 503' });
    await ctx.app.qg.homelab.checkAll();
    await ctx.app.qg.homelab.checkAll();
    ctx.clock.current += 86_400_000;
    const profile = await create('TV');
    const { secret } = homeProfileLinkSchema.parse(
      (await call('POST', `/api/home/profiles/${profile.id}/link`)).json(),
    );
    const cards = async (...shown: HomeWidgetId[]) => {
      const widgets = profile.widgets.map(({ id }) => ({ id, visible: shown.includes(id) }));
      await call('PATCH', `/api/home/profiles/${profile.id}`, { widgets });
      return screenSchema.parse((await screen(secret)).json()).cards;
    };
    const lines = async (id: HomeWidgetId, ...others: HomeWidgetId[]) =>
      (await cards(id, ...others)).find((card) => card.id === id)?.lines;

    expect(await lines('needs', 'tasks', 'homelab')).toEqual([
      { ...PLAIN, label: 'Non risponde', text: 'File', status: 'down' },
      { ...PLAIN, label: 'Scaduta', text: 'Pagare la bolletta', tone: 'bad' },
    ]);
    expect(await lines('needs', 'review')).toEqual([
      { ...PLAIN, text: 'Tutto a posto.', tone: 'muted' },
    ]);
    expect((await lines('week', 'tasks'))?.map((item) => item.text)).toEqual([
      'Attività completate',
    ]);
    expect((await lines('week', 'expenses'))?.[0]?.value).toMatch(/4,50/);
    // Nothing to sum up: a screen made only for the curiosities stays so.
    expect((await cards('week', 'needs', 'curiosities')).map((card) => card.id)).toEqual([
      'curiosities',
    ]);
  });

  it('lists every service with its state, the stopped ones first', async () => {
    const { ctx, call, screen, create } = await setup();
    const { id } = await create('TV');
    const { secret } = homeProfileLinkSchema.parse(
      (await call('POST', `/api/home/profiles/${id}/link`)).json(),
    );
    const homelab = async () =>
      screenSchema.parse((await screen(secret)).json()).cards.find((card) => card.id === 'homelab');
    expect((await homelab())?.lines.map((line) => line.text)).toEqual([
      'Nessun servizio da seguire.',
    ]);

    for (const name of ['Musica', 'File']) {
      const url = `https://${name.toLowerCase()}.lan`;
      await call('POST', '/api/homelab/services', { name, url });
    }
    ctx.checker.set('https://file.lan', { ok: false, error: 'HTTP 503' });
    await ctx.app.qg.homelab.checkAll();
    await ctx.app.qg.homelab.checkAll();
    expect(await homelab()).toEqual({
      id: 'homelab',
      title: 'Homelab · 1/2 attivi',
      lines: [
        { ...PLAIN, text: 'File', value: 'fermo', tone: 'bad', status: 'down' },
        { ...PLAIN, text: 'Musica', status: 'up' },
      ],
      more: 0,
    });
  });

  it('gives the month to the phone, only with the agenda in the profile', async () => {
    const { call, screen, create } = await setup();
    await call('POST', '/api/home/capture', { text: 'e: oggi 18-19 Palestra' });
    // From the evening of one day to the next one.
    await call('POST', '/api/calendar/events', {
      calendarId: 1,
      title: 'Viaggio',
      description: '',
      location: '',
      rrule: null,
      reminders: [],
      allDay: false,
      start: '2026-12-02T22:00:00.000Z',
      end: '2026-12-03T05:00:00.000Z',
    });
    const profile = await create('iPhone');
    const { secret } = homeProfileLinkSchema.parse(
      (await call('POST', `/api/home/profiles/${profile.id}/link`)).json(),
    );
    const calendar = async () =>
      screenCalendarSchema.parse((await screen(secret, '/api/screen/calendar')).json()).days;
    const days = await calendar();
    expect(days?.map(({ date, events }) => [date, events.map((e) => [e.time, e.title])])).toEqual([
      [
        '2026-12-02',
        [
          ['18:00', 'Palestra'],
          ['23:00', 'Viaggio'],
        ],
      ],
      ['2026-12-03', [[null, 'Viaggio']]],
    ]);
    expect(days?.[0]?.events[0]).toMatchObject({ end: '2026-12-02T18:00:00.000Z' });
    expect(days?.[0]?.events[0]?.color).toMatch(/^#/);

    const widgets = profile.widgets.map(({ id }) => ({ id, visible: id === 'curiosities' }));
    await call('PATCH', `/api/home/profiles/${profile.id}`, { widgets });
    expect(await calendar()).toBeNull();
    expect((await screen('altro', '/api/screen/calendar')).statusCode).toBe(404);
  });

  it('opens nothing else, and stops working when replaced or removed', async () => {
    const { call, screen, create } = await setup();
    const { id } = await create('TV');
    const link = async () =>
      homeProfileLinkSchema.parse((await call('POST', `/api/home/profiles/${id}/link`)).json())
        .secret;
    const first = await link();
    for (const url of ['/api/home', '/api/diary/entries', '/api/books']) {
      expect((await screen(first, url)).statusCode, url).toBe(401);
    }
    const second = await link();
    expect((await screen(first)).statusCode).toBe(404);
    expect((await screen(second)).statusCode).toBe(200);
    await call('DELETE', `/api/home/profiles/${id}/link`);
    expect((await screen(second)).statusCode).toBe(404);
    expect((await screen('')).statusCode).toBe(404);
  });
});
