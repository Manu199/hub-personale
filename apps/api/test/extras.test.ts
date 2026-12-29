import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  apiErrorSchema,
  bookmarkListSchema,
  bookmarkSchema,
  captureResultSchema,
  captureTokenListSchema,
  createdCaptureTokenSchema,
  expenseMonthSchema,
  expenseSchema,
  globalSearchResultsSchema,
  homeSchema,
  homelabSchema,
  proxmoxStatusSchema,
  serviceSchema,
} from '@qg/shared';
import { ProxmoxError } from '../src/integrations/proxmox/client';
import { CSRF, createTestApp, login, type TestAppOptions, type TestContext } from './helpers';

const contexts: TestContext[] = [];
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.close();
});

/** Wednesday 2 December 2026, 10:00 in Italy. */
const WEDNESDAY_10 = Date.UTC(2026, 11, 2, 9, 0, 0);

async function setup(options: TestAppOptions = {}) {
  const ctx = await createTestApp({ clockStart: WEDNESDAY_10, ...options });
  contexts.push(ctx);
  const cookies = await login(ctx.app, { remember: true });
  const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
    ctx.app.inject({
      method,
      url,
      cookies,
      headers: method === 'GET' ? {} : CSRF,
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
  return { ctx, call };
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

describe('bookmarks', () => {
  it('keeps the order chosen by dragging and puts new links on top', async () => {
    const { ctx, call } = await setup();
    const add = async (name: string) => {
      ctx.http.page(`https://${name}.example.com/`, `<title>${name}</title>`, {
        'Content-Type': 'text/html',
      });
      ctx.clock.advance(1000);
      return bookmarkSchema.parse(
        (await call('POST', '/api/bookmarks', { url: `https://${name}.example.com/` })).json(),
      ).id;
    };
    const titles = async () =>
      bookmarkListSchema
        .parse((await call('GET', '/api/bookmarks')).json())
        .bookmarks.map((bookmark) => bookmark.title);
    const one = await add('uno');
    const two = await add('due');
    const three = await add('tre');
    expect(await titles()).toEqual(['tre', 'due', 'uno']);
    const saved = await call('PUT', '/api/bookmarks/order', { ids: [one, three, two] });
    expect(saved.statusCode).toBe(200);
    expect(await titles()).toEqual(['uno', 'tre', 'due']);
    await add('quattro');
    expect(await titles()).toEqual(['quattro', 'uno', 'tre', 'due']);
  });

  it('saves a link with the page preview and its image', async () => {
    const { ctx, call } = await setup();
    ctx.http.page(
      'https://blog.example.com/sqlite',
      `<html><head><title>Fallback</title>
        <meta property="og:title" content="Guida a SQLite &amp; WAL">
        <meta property="og:description" content="Come funziona il journal.">
        <meta property="og:site_name" content="Blog">
        <meta property="og:image" content="/cover.png"></head><body></body></html>`,
      { 'Content-Type': 'text/html; charset=utf-8' },
    );
    ctx.http.page('https://blog.example.com/cover.png', PNG, { 'Content-Type': 'image/png' });

    const created = await call('POST', '/api/bookmarks', {
      url: 'https://blog.example.com/sqlite',
      tags: ['#Database', 'scuola/info'],
    });
    expect(created.statusCode).toBe(201);
    const bookmark = bookmarkSchema.parse(created.json());
    expect(bookmark).toMatchObject({
      title: 'Guida a SQLite & WAL',
      description: 'Come funziona il journal.',
      siteName: 'Blog',
      hasImage: true,
      tags: ['database', 'scuola/info'],
      readAt: null,
      previewFailed: false,
    });

    const image = await call('GET', `/api/bookmarks/${String(bookmark.id)}/image`);
    expect(image.statusCode).toBe(200);
    expect(image.headers['content-type']).toBe('image/png');
    expect(image.headers['x-content-type-options']).toBe('nosniff');
    expect(image.rawPayload).toEqual(Buffer.from(PNG));

    const duplicate = await call('POST', '/api/bookmarks', {
      url: 'https://blog.example.com/sqlite',
    });
    expect(duplicate.statusCode).toBe(409);

    // Mark as read: it leaves the unread list.
    await call('PUT', `/api/bookmarks/${String(bookmark.id)}`, { read: true });
    const unread = bookmarkListSchema.parse((await call('GET', '/api/bookmarks')).json());
    expect(unread.bookmarks).toHaveLength(0);
    const all = bookmarkListSchema.parse(
      (await call('GET', '/api/bookmarks?status=all&tag=scuola')).json(),
    );
    expect(all.bookmarks.map((item) => item.id)).toEqual([bookmark.id]);
    expect(all.tags).toContainEqual({ name: 'database', count: 1 });
  });

  it('never fetches private addresses, also after a redirect', async () => {
    const { ctx, call } = await setup();
    ctx.dns.set('intranet.example', ['192.168.1.10']);
    const direct = bookmarkSchema.parse(
      (await call('POST', '/api/bookmarks', { url: 'http://intranet.example/admin' })).json(),
    );
    expect(direct).toMatchObject({ previewFailed: true, title: 'intranet.example' });
    expect(ctx.http.to('intranet.example')).toHaveLength(0);

    ctx.http.page('https://short.example/x', '', { Location: 'http://127.0.0.1:3000/api' }, 302);
    const redirected = bookmarkSchema.parse(
      (await call('POST', '/api/bookmarks', { url: 'https://short.example/x' })).json(),
    );
    expect(redirected.previewFailed).toBe(true);
    expect(ctx.http.to('127.0.0.1:3000')).toHaveLength(0);

    const refresh = await call('POST', `/api/bookmarks/${String(direct.id)}/refresh`);
    expect(refresh.statusCode).toBe(502);
    expect(apiErrorSchema.parse(refresh.json()).error.message).toMatch(/pagina/i);
  });

  it('refuses links that are not http(s)', async () => {
    const { call } = await setup();
    const response = await call('POST', '/api/bookmarks', { url: 'javascript:alert(1)' });
    expect(response.statusCode).toBe(400);
  });
});

describe('expenses', () => {
  it('files expenses by month with categories, comparison and trend', async () => {
    const { call } = await setup();
    const add = async (amountCents: number, category: string, date: string, note = '') =>
      expenseSchema.parse(
        (await call('POST', '/api/expenses', { amountCents, category, date, note })).json(),
      );
    await add(450, 'cibo', '2026-12-02', 'caffè');
    await add(3200, 'Trasporti', '2026-12-01', 'benzina');
    await add(1000, 'Palestra', '2026-12-01');
    await add(800, 'Cibo', '2026-11-02');
    await add(5000, 'Cibo', '2026-11-20');

    const future = await call('POST', '/api/expenses', {
      amountCents: 100,
      category: 'Cibo',
      date: '2026-12-03',
    });
    expect(future.statusCode).toBe(400);

    const month = expenseMonthSchema.parse((await call('GET', '/api/expenses')).json());
    expect(month.month).toBe('2026-12');
    expect(month.totalCents).toBe(4650);
    expect(month.previousTotalCents).toBe(5800);
    expect(month.expenses[0]).toMatchObject({ category: 'Cibo', note: 'caffè' });
    expect(month.byCategory).toEqual([
      { category: 'Trasporti', totalCents: 3200, previousCents: 0, count: 1 },
      { category: 'Palestra', totalCents: 1000, previousCents: 0, count: 1 },
      // While the month is going it is compared with 1-2 November only.
      { category: 'Cibo', totalCents: 450, previousCents: 800, count: 1 },
    ]);
    expect(month.previousPeriodCents).toBe(800);
    expect(month.trend).toHaveLength(6);
    expect(month.trend.at(-2)).toEqual({ month: '2026-11', totalCents: 5800 });
    expect(month.categories).toContain('Palestra');

    // The Home compares with the same days of last month (1-2 November).
    const home = homeSchema.parse((await call('GET', '/api/home')).json());
    expect(home.expenses).toMatchObject({ totalCents: 4650, previousTotalCents: 800 });
    expect(home.expenses.byCategory.at(-1)).toEqual({
      category: 'Cibo',
      totalCents: 450,
      previousCents: 800,
    });
    // Monday 30 November to Wednesday 2 December; nothing on 23-25 November.
    expect(home.week).toEqual({ expensesCents: 4650, previousExpensesCents: 0, tasksDone: 0 });

    const november = expenseMonthSchema.parse(
      (await call('GET', '/api/expenses?month=2026-11')).json(),
    );
    expect(november.expenses).toHaveLength(2);
    // A closed month is compared with the whole one before; a category gone stays in the list.
    await add(700, 'Regali', '2026-10-31');
    const closed = expenseMonthSchema.parse(
      (await call('GET', '/api/expenses?month=2026-11')).json(),
    );
    expect(closed.previousPeriodCents).toBe(700);
    expect(closed.byCategory).toContainEqual({
      category: 'Regali',
      totalCents: 0,
      previousCents: 700,
      count: 0,
    });
    const removed = await call('DELETE', `/api/expenses/${String(november.expenses[0]?.id)}`);
    expect(removed.statusCode).toBe(200);
  });

  it('takes expenses and links from the quick capture', async () => {
    const { call } = await setup();
    const capture = async (text: string) =>
      captureResultSchema.parse((await call('POST', '/api/home/capture', { text })).json());

    const expense = await capture('s: ieri 12,50 #cibo pizza con Marco');
    expect(expense).toMatchObject({ kind: 'expense', url: '/spese?mese=2026-12' });
    expect(expense.message).toContain('ieri');
    const month = expenseMonthSchema.parse((await call('GET', '/api/expenses')).json());
    expect(month.expenses[0]).toMatchObject({
      amountCents: 1250,
      category: 'Cibo',
      note: 'pizza con Marco',
      date: '2026-12-01',
    });

    const unknown = await capture('s: 3 parcheggio');
    expect(unknown.kind).toBe('expense');
    const after = expenseMonthSchema.parse((await call('GET', '/api/expenses')).json());
    expect(after.expenses[0]).toMatchObject({ category: 'Altro', note: 'parcheggio' });

    const link = await capture('https://example.org/articolo #reti');
    expect(link).toMatchObject({ kind: 'bookmark', url: '/segnalibri' });
    const bookmarks = bookmarkListSchema.parse((await call('GET', '/api/bookmarks')).json());
    expect(bookmarks.bookmarks[0]).toMatchObject({
      url: 'https://example.org/articolo',
      tags: ['reti'],
    });
  });
});

describe('capture tokens', () => {
  it('lets a personal token capture without session or CSRF, until it is revoked', async () => {
    const { ctx, call } = await setup();
    const created = await call('POST', '/api/capture/tokens', { name: 'iPhone' });
    expect(created.statusCode).toBe(201);
    const { token, secret } = createdCaptureTokenSchema.parse(created.json());
    expect(secret).toMatch(/^qgc_/);
    expect(token.hint).toBe(`${secret.slice(0, 8)}…`);

    const external = (authorization?: string) =>
      ctx.app.inject({
        method: 'POST',
        url: '/api/capture',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '203.0.113.7',
          ...(authorization ? { authorization } : {}),
        },
        payload: { text: 't: domani comprare il latte' },
      });

    expect((await external()).statusCode).toBe(401);
    expect((await external('Bearer qgc_sbagliato')).statusCode).toBe(401);
    const ok = await external(`Bearer ${secret}`);
    expect(ok.statusCode).toBe(201);
    expect(captureResultSchema.parse(ok.json())).toMatchObject({ kind: 'task' });

    const list = captureTokenListSchema.parse((await call('GET', '/api/capture/tokens')).json());
    expect(list.tokens[0]?.lastUsedAt).not.toBeNull();
    expect(JSON.stringify(list)).not.toContain(secret);

    // Token management itself needs the session.
    const anonymous = await ctx.app.inject({ method: 'GET', url: '/api/capture/tokens' });
    expect(anonymous.statusCode).toBe(401);

    await call('DELETE', `/api/capture/tokens/${String(token.id)}`);
    expect((await external(`Bearer ${secret}`)).statusCode).toBe(401);
  });
});

describe('homelab', () => {
  it('declares a service down after two failed checks and notifies the change', async () => {
    const { ctx, call } = await setup();
    await call('PUT', '/api/notifications/settings', {
      ntfy: {
        enabled: true,
        serverUrl: 'https://ntfy.example.org/',
        topic: 'qg-test',
        token: null,
      },
      alerts: { newDevice: false, bruteForce: true },
    });
    const url = 'https://jellyfin.lan:8920';
    const created = await call('POST', '/api/homelab/services', {
      name: 'Jellyfin',
      url,
      openUrl: ' https://jellyfin.example.org/ ',
      skipTlsVerify: true,
    });
    expect(created.statusCode).toBe(201);
    const service = serviceSchema.parse(created.json());
    expect(service).toMatchObject({
      status: 'up',
      latencyMs: 12,
      kind: 'http',
      openUrl: 'https://jellyfin.example.org/',
    });
    expect(ctx.checker.calls[0]).toEqual({ url, skipTlsVerify: true });

    const { homelab } = ctx.app.qg;
    ctx.checker.set(url, { ok: false, error: 'HTTP 503' });
    ctx.clock.advance(60_000);
    await homelab.checkAll();
    expect(homelab.get(service.id).status).toBe('up');
    ctx.clock.advance(60_000);
    await homelab.checkAll();
    const down = homelab.get(service.id);
    expect(down).toMatchObject({ status: 'down', lastError: 'HTTP 503' });
    await vi.waitFor(() => expect(ctx.http.to('ntfy.example.org')).toHaveLength(1));
    expect(JSON.parse(String(ctx.http.to('ntfy.example.org')[0]?.body))).toMatchObject({
      title: 'Jellyfin non risponde',
    });

    ctx.checker.set(url, { ok: true });
    ctx.clock.advance(60_000);
    await homelab.checkAll();
    expect(homelab.get(service.id).status).toBe('up');
    await vi.waitFor(() => expect(ctx.http.to('ntfy.example.org')).toHaveLength(2));

    const page = homelabSchema.parse((await call('GET', '/api/homelab')).json());
    expect(page.services[0]?.uptime24h).toBe(50);
    expect(page.proxmox.configured).toBe(false);
    const home = homeSchema.parse((await call('GET', '/api/home')).json());
    expect(home.homelab).toEqual({
      total: 1,
      up: 1,
      down: [],
      links: [
        { id: service.id, name: 'Jellyfin', url: 'https://jellyfin.example.org/', status: 'up' },
      ],
    });
  });

  it('keeps the address to open optional and validates it', async () => {
    const { call } = await setup();
    const created = serviceSchema.parse(
      (
        await call('POST', '/api/homelab/services', { name: 'NAS', url: 'tcp://192.168.1.9:22' })
      ).json(),
    );
    expect(created.openUrl).toBeNull();
    const invalid = await call('PUT', `/api/homelab/services/${String(created.id)}`, {
      name: 'NAS',
      url: 'tcp://192.168.1.9:22',
      openUrl: 'smb://nas',
    });
    expect(invalid.statusCode).toBe(400);
    const withLink = await call('PUT', `/api/homelab/services/${String(created.id)}`, {
      name: 'NAS',
      url: 'tcp://192.168.1.9:22',
      openUrl: 'http://192.168.1.9:5000',
    });
    expect(serviceSchema.parse(withLink.json()).openUrl).toBe('http://192.168.1.9:5000');
    const cleared = await call('PUT', `/api/homelab/services/${String(created.id)}`, {
      name: 'NAS',
      url: 'tcp://192.168.1.9:22',
      openUrl: '',
    });
    expect(serviceSchema.parse(cleared.json()).openUrl).toBeNull();
  });

  it('accepts tcp:// targets and refuses other schemes', async () => {
    const { call } = await setup();
    const tcp = await call('POST', '/api/homelab/services', {
      name: 'SSH',
      url: 'tcp://192.168.1.2:22',
    });
    expect(serviceSchema.parse(tcp.json()).kind).toBe('tcp');
    const ftp = await call('POST', '/api/homelab/services', { name: 'FTP', url: 'ftp://x:21' });
    expect(ftp.statusCode).toBe(400);
  });

  it('reads the Proxmox node and its guests, and reports errors', async () => {
    const env = {
      PROXMOX_URL: 'https://pve.test:8006',
      PROXMOX_TOKEN_ID: 'qg@pve!qg',
      PROXMOX_TOKEN_SECRET: '00000000-0000-0000-0000-000000000000',
    };
    const { ctx, call } = await setup({ env });
    ctx.proxmox.responses.set('/nodes', [{ node: 'pve', status: 'online' }]);
    ctx.proxmox.responses.set('/nodes/pve/status', {
      cpu: 0.25,
      cpuinfo: { cpus: 8 },
      memory: { used: 8e9, total: 16e9 },
      rootfs: { used: 40e9, total: 100e9 },
      uptime: 86_400,
      loadavg: ['0.50', '0.40', '0.30'],
      pveversion: 'pve-manager/9.1.0',
    });
    ctx.proxmox.responses.set('/nodes/pve/lxc', [
      { vmid: 108, name: 'qg', status: 'running', cpu: 0.02, mem: 3e8, maxmem: 1e9, uptime: 600 },
      { vmid: 101, name: 'nextcloud', status: 'stopped' },
    ]);
    const page = homelabSchema.parse((await call('GET', '/api/homelab')).json());
    expect(page.proxmox.node).toMatchObject({
      name: 'pve',
      cpus: 8,
      memTotal: 16e9,
      loadAverage: [0.5, 0.4, 0.3],
    });
    expect(page.proxmox.guests.map((guest) => [guest.vmid, guest.type, guest.status])).toEqual([
      [101, 'lxc', 'stopped'],
      [108, 'lxc', 'running'],
    ]);

    const broken = await setup({ env });
    broken.ctx.proxmox.failure = new ProxmoxError('Token rifiutato da Proxmox.');
    const failed = proxmoxStatusSchema.parse(
      (await broken.call('GET', '/api/homelab/proxmox')).json(),
    );
    expect(failed).toMatchObject({
      configured: true,
      node: null,
      error: 'Token rifiutato da Proxmox.',
    });
  });
});

describe('global search', () => {
  it('finds entries, events, tasks, files and bookmarks', async () => {
    const { ctx, call } = await setup();
    const capture = (text: string) => call('POST', '/api/home/capture', { text });
    await capture('Gita al lago di Garda con la classe');
    await capture('e: sabato 9-12 uscita sul Garda');
    await capture('t: domani stampare la mappa del Garda');
    await capture('https://example.org/garda #viaggi');
    ctx.http.nextcloud.addFile('/Scuola/Relazione Garda.pdf', 'pdf');

    const response = await call('GET', '/api/search?q=garda');
    expect(response.statusCode).toBe(200);
    const results = globalSearchResultsSchema.parse(response.json());
    expect(results.entries).toHaveLength(1);
    expect(results.entries[0]?.snippet).toContain('Garda');
    expect(results.events[0]).toMatchObject({ title: 'uscita sul Garda', date: '2026-12-05' });
    expect(results.tasks[0]).toMatchObject({ title: 'stampare la mappa del Garda', done: false });
    expect(results.files.available).toBe(true);
    expect(results.files.items[0]).toMatchObject({ name: 'Relazione Garda.pdf', kind: 'file' });
    expect(results.bookmarks[0]).toMatchObject({ url: 'https://example.org/garda' });

    const short = await call('GET', '/api/search?q=g');
    expect(short.statusCode).toBe(400);
  });

  it('still answers when the Drive is not configured', async () => {
    const { call } = await setup({ withoutNextcloud: true });
    const results = globalSearchResultsSchema.parse(
      (await call('GET', '/api/search?q=qualcosa')).json(),
    );
    expect(results.files).toEqual({ available: false, items: [] });
  });
});
