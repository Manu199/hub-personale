import { afterEach, describe, expect, it } from 'vitest';
import { apiErrorSchema, portfolioSchema, quoteSchema, watchlistSchema } from '@qg/shared';
import { openDatabase } from '../src/db/client';
import { CSRF, createTestApp, login, type TestAppOptions, type TestContext } from './helpers';

const contexts: TestContext[] = [];
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.close();
});

async function setup(options: TestAppOptions = {}) {
  const ctx = await createTestApp(options);
  contexts.push(ctx);
  const cookies = await login(ctx.app, { remember: true });
  const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
    ctx.app.inject({
      method,
      url,
      cookies,
      ...(method === 'GET' ? {} : { headers: CSRF }),
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
  ctx.market.set('AAPL', 200, 190, 'USD', 'Apple Inc.');
  ctx.market.set('ENI.MI', 14.5, 14, 'EUR', 'Eni S.p.A.');
  // ECB rates through Frankfurter: 1 EUR = 1.25 USD.
  ctx.http.json('api.frankfurter.dev', { date: '2026-12-01', rates: { USD: 1.25, GBP: 0.85 } });
  return { ctx, call, cookies };
}

describe('watchlist', () => {
  it('has no after-hours on an exchange without them', async () => {
    // 23:00 in Italy: Milan is closed, New York is in its after-hours.
    const { ctx, call } = await setup({ clockStart: Date.UTC(2026, 11, 2, 22) });
    for (const symbol of ['AAPL', 'ENI.MI']) {
      const price = ctx.market.prices.get(symbol);
      if (price) price.marketState = 'post';
      await call('POST', '/api/market/watchlist', { symbol });
    }
    const list = watchlistSchema.parse((await call('GET', '/api/market/watchlist')).json());
    expect(list.items.map((item) => item.quote?.marketState)).toEqual(['post', 'closed']);
  });

  it('adds validated symbols with their price, reorders and removes them', async () => {
    const { call } = await setup();
    let res = await call('POST', '/api/market/watchlist', { symbol: 'aapl' });
    expect(res.statusCode).toBe(201);
    await call('POST', '/api/market/watchlist', { symbol: 'ENI.MI' });
    const list = watchlistSchema.parse((await call('GET', '/api/market/watchlist')).json());
    expect(list.items.map((item) => [item.symbol, item.name, item.currency])).toEqual([
      ['AAPL', 'Apple Inc.', 'USD'],
      ['ENI.MI', 'Eni S.p.A.', 'EUR'],
    ]);
    expect(list.items[0]?.quote).toMatchObject({
      price: 200,
      change: 10,
      changePercent: 5.2632,
      provider: 'yahoo',
      delayed: true,
      stale: false,
    });

    res = await call('POST', '/api/market/watchlist', { symbol: 'AAPL' });
    expect(apiErrorSchema.parse(res.json()).error.message).toBe('AAPL è già nella lista.');
    res = await call('POST', '/api/market/watchlist', { symbol: 'NOPE' });
    expect(apiErrorSchema.parse(res.json()).error.message).toBe('Simbolo «NOPE» non trovato.');
    res = await call('POST', '/api/market/watchlist', { symbol: 'a b' });
    expect(res.statusCode).toBe(400);

    res = await call('PUT', '/api/market/watchlist-order', { symbols: ['ENI.MI', 'AAPL'] });
    expect(watchlistSchema.parse(res.json()).items.map((item) => item.symbol)).toEqual([
      'ENI.MI',
      'AAPL',
    ]);
    res = await call('DELETE', '/api/market/watchlist/ENI.MI');
    expect(watchlistSchema.parse(res.json()).items.map((item) => item.symbol)).toEqual(['AAPL']);
  });

  it('keeps the last price when the provider fails, and after a restart', async () => {
    const database = openDatabase(':memory:');
    const first = await setup({ database });
    await first.call('POST', '/api/market/watchlist', { symbol: 'AAPL' });
    first.ctx.market.failing = true;
    await first.ctx.app.qg.market.refresh();
    const stale = quoteSchema.parse((await first.call('GET', '/api/market/quotes/AAPL')).json());
    expect(stale).toMatchObject({ price: 200, stale: true });
    await first.ctx.close();
    contexts.splice(contexts.indexOf(first.ctx), 1);

    // Restart: the saved price is shown (stale until a provider confirms it).
    const second = await setup({ database });
    second.ctx.market.failing = true;
    const restored = quoteSchema.parse(
      (await second.call('GET', '/api/market/quotes/AAPL')).json(),
    );
    expect(restored).toMatchObject({ price: 200, previousClose: 190, stale: true });
    second.ctx.market.failing = false;
    second.ctx.market.set('AAPL', 201, 190);
    await second.ctx.app.qg.market.refresh();
    expect(second.ctx.app.qg.market.quote('AAPL')).toMatchObject({ price: 201, stale: false });
    database.close();
  });

  it('finds commodities by their Italian name and saves them with it', async () => {
    const { call, ctx } = await setup();
    ctx.market.set('GC=F', 3733.7, 3700, 'USD', 'Gold Feb 27');
    const search = (await call('GET', '/api/market/search?q=oro')).json<{
      results: { symbol: string; name: string; type: string }[];
    }>();
    expect(search.results[0]).toMatchObject({
      symbol: 'GC=F',
      name: 'Oro',
      type: 'Materia prima',
    });
    // Still answered while the quote provider is down.
    ctx.market.failing = true;
    const offline = (await call('GET', '/api/market/search?q=petrolio')).json<{
      results: { symbol: string }[];
    }>();
    expect(offline.results.map((result) => result.symbol)).toEqual(['CL=F', 'BZ=F']);
    ctx.market.failing = false;

    const res = await call('POST', '/api/market/watchlist', { symbol: 'gc=f' });
    expect(res.statusCode).toBe(201);
    expect(watchlistSchema.parse(res.json()).items).toEqual([
      expect.objectContaining({ symbol: 'GC=F', name: 'Oro', currency: 'USD' }),
    ]);
  });

  it('searches, gives history and sparklines, and reports exchange hours', async () => {
    const { call } = await setup();
    const search = (await call('GET', '/api/market/search?q=apple')).json<{
      results: { symbol: string }[];
    }>();
    expect(search.results.map((result) => result.symbol)).toEqual(['AAPL']);
    const history = (await call('GET', '/api/market/history/AAPL?range=1y')).json<{
      points: unknown[];
      currency: string;
    }>();
    expect(history).toMatchObject({ currency: 'USD' });
    expect(history.points).toHaveLength(30);
    const sparks = (await call('GET', '/api/market/sparklines?symbols=AAPL,ENI.MI')).json<{
      sparklines: Record<string, number[]>;
    }>();
    expect(Object.keys(sparks.sparklines)).toEqual(['AAPL', 'ENI.MI']);
    expect(sparks.sparklines.AAPL?.length).toBeLessThanOrEqual(80);
    const status = (await call('GET', '/api/market/status')).json<{
      exchanges: { exchange: string }[];
    }>();
    expect(status.exchanges.map((item) => item.exchange)).toEqual(['US', 'MIL', 'XETRA']);
  });
});

describe('real time through Finnhub', () => {
  it('streams US trades over one WebSocket, re-subscribing after a reconnect', async () => {
    const { ctx, call } = await setup({ env: { FINNHUB_API_KEY: 'test-finnhub-key-123' } });
    // Finnhub REST answers for the previous close and the market state.
    ctx.http.json('finnhub.io', {
      c: 199,
      pc: 190,
      t: 1_796_140_000,
      isOpen: true,
      session: 'regular',
    });
    await call('POST', '/api/market/watchlist', { symbol: 'AAPL' });
    await call('POST', '/api/market/watchlist', { symbol: 'ENI.MI' });
    await ctx.app.qg.market.refresh();
    expect(ctx.sockets).toHaveLength(1);
    const socket = ctx.sockets[0]!;
    expect(socket.url).toBe('wss://ws.finnhub.io?token=test-finnhub-key-123');
    socket.open();
    // Only the US symbol goes to Finnhub; Milan stays on Yahoo.
    expect(socket.sent).toEqual([{ type: 'subscribe', symbol: 'AAPL' }]);

    const received: unknown[] = [];
    ctx.app.qg.market.events.on('quotes', (quotes: unknown[]) => received.push(...quotes));
    socket.receive({ type: 'trade', data: [{ s: 'AAPL', p: 202.5, t: 1_796_140_500_000, v: 10 }] });
    ctx.app.qg.market.flush();
    expect(received).toEqual([
      expect.objectContaining({
        symbol: 'AAPL',
        price: 202.5,
        change: 12.5,
        provider: 'finnhub',
        delayed: false,
      }),
    ]);
    expect(ctx.app.qg.market.quote('ENI.MI')).toMatchObject({ provider: 'yahoo', delayed: true });
    const status = (await call('GET', '/api/market/status')).json<{ realtime: boolean }>();
    expect(status.realtime).toBe(true);

    // The connection drops: QG waits (1 s, then 2 s…) and reconnects with the same symbols.
    socket.close();
    expect((await call('GET', '/api/market/status')).json<{ realtime: boolean }>().realtime).toBe(
      false,
    );
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect(ctx.sockets).toHaveLength(2);
    ctx.sockets[1]!.open();
    expect(ctx.sockets[1]!.sent).toEqual([{ type: 'subscribe', symbol: 'AAPL' }]);
  });
});

describe('commodities and crypto in real time', () => {
  it('streams spot commodities and Binance crypto, recording the spot close itself', async () => {
    // Wednesday 16 December 2026, 10:00 in New York.
    const start = Date.UTC(2026, 11, 16, 15, 0, 0);
    const { ctx, call } = await setup({
      env: { FINNHUB_API_KEY: 'test-finnhub-key-123' },
      clockStart: start,
    });
    const market = ctx.app.qg.market;
    ctx.market.set('GC=F', 3733.7, 3700, 'USD', 'Gold Feb 27');
    ctx.market.set('BTC-USD', 45000, 44000, 'USD', 'Bitcoin USD');
    const res = await call('POST', '/api/market/watchlist', { symbol: 'GC=F' });
    expect(res.statusCode).toBe(201);
    // The future is another price: the spot one arrives from the stream.
    expect(watchlistSchema.parse(res.json()).items[0]).toMatchObject({
      name: 'Oro',
      exchange: 'Spot',
      quote: null,
    });
    await call('POST', '/api/market/watchlist', { symbol: 'BTC-USD' });
    await market.refresh();
    const socket = ctx.sockets[0]!;
    socket.open();
    expect(socket.sent).toEqual(
      expect.arrayContaining([
        { type: 'subscribe', symbol: 'OANDA:XAU_USD' },
        { type: 'subscribe', symbol: 'BINANCE:BTCUSDT' },
      ]),
    );
    expect(socket.sent).toHaveLength(2);

    socket.receive({
      type: 'trade',
      data: [
        { s: 'OANDA:XAU_USD', p: 3708.5, t: start },
        { s: 'BINANCE:BTCUSDT', p: 45100, t: start },
      ],
    });
    expect(market.quote('GC=F')).toMatchObject({
      price: 3708.5,
      previousClose: null,
      provider: 'finnhub',
      delayed: false,
      marketState: 'open',
    });

    // Yahoo's future never replaces the spot price; for crypto it brings the previous close.
    await market.refresh();
    expect(market.quote('GC=F')).toMatchObject({ price: 3708.5, provider: 'finnhub' });
    expect(market.quote('BTC-USD')).toMatchObject({
      price: 45100,
      previousClose: 44000,
      provider: 'finnhub',
      delayed: false,
      marketState: 'open',
    });

    // 18:00 in New York is a new trading day: the last price becomes the previous close.
    socket.receive({
      type: 'trade',
      data: [{ s: 'OANDA:XAU_USD', p: 3712, t: start + 8 * 3_600_000 }],
    });
    expect(market.quote('GC=F')).toMatchObject({
      price: 3712,
      previousClose: 3708.5,
      change: 3.5,
    });

    // Saturday: no trades, and the state follows the clock.
    ctx.clock.advance(3 * 24 * 3_600_000);
    await market.refresh();
    expect(market.quote('GC=F')).toMatchObject({ price: 3712, marketState: 'closed' });
  });

  it('refreshes delayed prices every 15 seconds while a page watches', async () => {
    const { ctx, call } = await setup();
    await call('POST', '/api/market/watchlist', { symbol: 'ENI.MI' });
    const market = ctx.app.qg.market;
    const release = market.watch();
    ctx.market.set('ENI.MI', 14.9, 14.5, 'EUR');
    await new Promise((resolve) => setTimeout(resolve, 15_200));
    expect(market.quote('ENI.MI')).toMatchObject({ price: 14.9 });
    release();
    release();
    ctx.market.set('ENI.MI', 15.2, 14.5, 'EUR');
    await new Promise((resolve) => setTimeout(resolve, 15_200));
    expect(market.quote('ENI.MI')).toMatchObject({ price: 14.9 });
  }, 40_000);
});

describe('portfolio', () => {
  it('values positions in euro with decimal maths', async () => {
    const { call } = await setup();
    let res = await call('POST', '/api/market/positions', {
      symbol: 'AAPL',
      quantity: '10',
      avgPrice: '150',
      currency: 'USD',
      note: '',
    });
    expect(res.statusCode).toBe(201);
    res = await call('POST', '/api/market/positions', {
      symbol: 'ENI.MI',
      quantity: '0,1',
      avgPrice: '0.2',
      currency: 'EUR',
      note: 'prova decimali',
    });
    const portfolio = portfolioSchema.parse(res.json());
    const apple = portfolio.positions.find((position) => position.symbol === 'AAPL');
    // 10 × 200 USD = 2000 USD = 1600 EUR; cost 1500 USD = 1200 EUR; today +10 USD × 10 = 80 EUR.
    expect(apple).toMatchObject({
      marketValue: '2000.00',
      marketValueEur: '1600.00',
      costEur: '1200.00',
      dayChangeEur: '80.00',
      totalPlEur: '400.00',
      totalPlPercent: '33.33',
    });
    const eni = portfolio.positions.find((position) => position.symbol === 'ENI.MI');
    // 0.1 × 0.2 = 0.02 exactly (no 0.020000000000000004).
    expect(eni).toMatchObject({ quantity: '0.1', costEur: '0.02', marketValueEur: '1.45' });
    expect(portfolio.totals).toEqual({
      marketValueEur: '1601.45',
      costEur: '1200.02',
      dayChangeEur: '80.05',
      totalPlEur: '401.43',
      totalPlPercent: '33.45',
      missing: 0,
    });
    expect(portfolio.fx).toEqual({ date: '2026-12-01', rates: { USD: 1.25, GBP: 0.85, EUR: 1 } });

    res = await call('POST', '/api/market/positions', {
      symbol: 'AAPL',
      quantity: '-1',
      avgPrice: '1',
      currency: 'USD',
      note: '',
    });
    expect(apiErrorSchema.parse(res.json()).error.issues?.[0]?.message).toBe(
      'La quantità deve essere maggiore di zero.',
    );
  });
});

describe('exchange rates', () => {
  it('uses the saved rates for 5 minutes when the service does not answer', async () => {
    const { ctx, call } = await setup();
    const asked = () => ctx.http.to('api.frankfurter.dev').length;
    await call('GET', '/api/market/portfolio');
    const before = asked();
    ctx.http.unreachable('api.frankfurter.dev');
    ctx.clock.advance(61 * 60_000);
    await call('GET', '/api/market/portfolio');
    await call('GET', '/api/market/portfolio');
    expect(asked()).toBe(before + 1);
    ctx.clock.advance(5 * 60_000);
    await call('GET', '/api/market/portfolio');
    expect(asked()).toBe(before + 2);
  });
});

describe('price alerts', () => {
  it('notifies once when crossed, and again only after re-arming', async () => {
    const { ctx, call } = await setup();
    await call('POST', '/api/notifications/subscriptions', {
      endpoint: 'https://push.example.net/send/abc',
      keys: {
        p256dh:
          'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
        auth: 'tBHItJI5svbpez7KI4CCXg',
      },
    });
    await call('POST', '/api/market/watchlist', { symbol: 'AAPL' });
    const once = (
      await call('POST', '/api/market/alerts', {
        symbol: 'AAPL',
        kind: 'above',
        threshold: '205',
        rearm: false,
      })
    ).json<{ id: number }>();
    await call('POST', '/api/market/alerts', {
      symbol: 'AAPL',
      kind: 'change',
      threshold: '9.5',
      rearm: true,
    });
    const pushes = () => ctx.http.to('push.example.net').length;
    const tick = async (price: number) => {
      ctx.market.set('AAPL', price, 190);
      await ctx.app.qg.market.refresh();
      await new Promise((resolve) => setImmediate(resolve));
    };

    await tick(204); // +7.4%: nothing yet
    expect(pushes()).toBe(0);
    await tick(206); // above 205 → fires and switches itself off (+8.4%: below 9.5)
    expect(pushes()).toBe(1);
    const alerts = (await call('GET', '/api/market/alerts?symbol=AAPL')).json<{
      alerts: { id: number; active: boolean }[];
    }>();
    expect(alerts.alerts.find((alert) => alert.id === once.id)?.active).toBe(false);
    await tick(204);
    await tick(209); // the one-shot alert is off; +10% → the change alert fires
    expect(pushes()).toBe(2);
    await tick(210); // still above 9.5%: no repeat
    expect(pushes()).toBe(2);
    await tick(200); // back under: re-armed
    await tick(209); // fires again
    expect(pushes()).toBe(3);
    // Stale prices never trigger.
    ctx.market.failing = true;
    await tick(250);
    expect(pushes()).toBe(3);
  });

  it('waits for a new crossing when it is switched back on past the threshold', async () => {
    const { ctx, call } = await setup();
    await call('POST', '/api/market/watchlist', { symbol: 'AAPL' });
    const { id } = (
      await call('POST', '/api/market/alerts', {
        symbol: 'AAPL',
        kind: 'above',
        threshold: '195',
        rearm: true,
      })
    ).json<{ id: number }>();
    const alerts = ctx.app.qg.priceAlerts;
    const tick = async (price: number) => {
      ctx.market.set('AAPL', price, 190);
      await ctx.app.qg.market.refresh();
    };
    alerts.setActive(id, false);
    alerts.setActive(id, true);
    await tick(201);
    expect(alerts.get(id).lastTriggeredAt).toBeNull();
    await tick(194);
    await tick(196);
    expect(alerts.get(id).lastTriggeredAt).not.toBeNull();
  });
});

describe('live stream', () => {
  it('sends the current prices and then the updates as Server-Sent Events', async () => {
    const { ctx, call, cookies } = await setup();
    await call('POST', '/api/market/watchlist', { symbol: 'AAPL' });
    await ctx.app.listen({ port: 0, host: '127.0.0.1' });
    const address = ctx.app.server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const response = await fetch(`http://127.0.0.1:${String(port)}/api/stream`, {
      headers: {
        cookie: Object.entries(cookies)
          .map(([name, value]) => `${name}=${value}`)
          .join('; '),
      },
    });
    expect(response.headers.get('content-type')).toBe('text/event-stream; charset=utf-8');
    expect(response.headers.get('x-accel-buffering')).toBe('no');
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let text = '';
    const readUntil = async (marker: string) => {
      while (!text.includes(marker)) {
        const chunk = (await reader.read()) as { done: boolean; value?: Uint8Array };
        if (chunk.done) break;
        text += decoder.decode(chunk.value);
      }
    };
    await readUntil('"price":200');
    expect(text).toContain('event: quotes');
    ctx.market.set('AAPL', 210, 190);
    await ctx.app.qg.market.refresh();
    await readUntil('"price":210');
    expect(text).toContain('"price":210');

    // A trade is on the page within half a second, together with the ones just before it.
    const at = Date.now();
    ctx.app.qg.market.onTrade('AAPL', 211, at);
    ctx.app.qg.market.onTrade('AAPL', 212, at);
    await readUntil('"price":212');
    expect(Date.now() - at).toBeLessThan(500);
    expect(text).not.toContain('"price":211');
    await reader.cancel();

    // Without a session: refused like every other API.
    const anonymous = await fetch(`http://127.0.0.1:${String(port)}/api/stream`);
    expect(anonymous.status).toBe(401);
  });
});
