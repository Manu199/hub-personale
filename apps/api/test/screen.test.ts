import { afterEach, describe, expect, it } from 'vitest';
import {
  homeProfileLinkSchema,
  homeProfilesSchema,
  homeSchema,
  screenSchema,
  type HomeWidgetId,
} from '@qg/shared';
import { CSRF, createTestApp, login, type TestContext } from './helpers';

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
      { label: 'Oggi 18:00', text: 'Palestra', value: null, tone: 'normal', detail: null },
    ]);
    expect(data.cards.find((card) => card.id === 'tasks')?.lines).toEqual([
      { label: 'Domani', text: 'Comprare il latte', value: null, tone: 'muted', detail: null },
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
        { label: null, text: 'File', value: 'fermo', tone: 'bad', detail: null },
        { label: null, text: 'Musica', value: 'attivo', tone: 'good', detail: null },
      ],
      more: 0,
    });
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
