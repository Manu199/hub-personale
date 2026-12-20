import { afterEach, describe, expect, it } from 'vitest';
import { patternScanSchema, symbolPatternsSchema } from '@qg/shared';
import { CSRF, createTestApp, login, type TestContext } from './helpers';

const contexts: TestContext[] = [];
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.close();
});

/** The owner's example, oldest first as Yahoo returns it. */
const example = [
  { date: '2026-12-11', open: 269.35, high: 270.55, low: 264.95, close: 265.65 },
  { date: '2026-12-14', open: 264.9, high: 272.2, low: 264.65, close: 270.35 },
  { date: '2026-12-15', open: 265, high: 273.8, low: 264.95, close: 269.75 },
  { date: '2026-12-16', open: 270.35, high: 277.85, low: 268.8, close: 275.65 },
  { date: '2026-12-17', open: 274.8, high: 280.4, low: 268.9, close: 273.25 },
];

async function setup() {
  const ctx = await createTestApp();
  contexts.push(ctx);
  const cookies = await login(ctx.app, { remember: true });
  const get = (url: string) => ctx.app.inject({ method: 'GET', url, cookies });
  ctx.market.set('AAPL', 273, 273.25, 'USD', 'Apple Inc.');
  ctx.market.set('ENI.MI', 14.5, 14, 'EUR', 'Eni S.p.A.');
  ctx.market.set('NVDA', 180, 178, 'USD', 'NVIDIA');
  for (const symbol of ['AAPL', 'ENI.MI', 'NVDA']) {
    await ctx.app.inject({
      method: 'POST',
      url: '/api/market/watchlist',
      cookies,
      headers: CSRF,
      payload: { symbol },
    });
  }
  return { ctx, get };
}

describe('candlestick patterns', () => {
  it('scans the last closed sessions of a symbol, most recent first', async () => {
    const { ctx, get } = await setup();
    ctx.market.candles.set('AAPL', example);
    const res = await get('/api/market/patterns/AAPL');
    expect(res.statusCode).toBe(200);
    const body = symbolPatternsSchema.parse(res.json());
    expect(body).toMatchObject({ symbol: 'AAPL', name: 'Apple Inc.', currency: 'USD' });
    expect(body.candles.map((candle) => candle.date)).toEqual([
      '2026-12-17',
      '2026-12-16',
      '2026-12-15',
      '2026-12-14',
    ]);
    expect(body.signals).toEqual([
      { id: '3dr-ribassista', name: 'Setup ribassista 3DR', action: 'SELL', level: 268.9 },
    ]);
  });

  it('scans the whole list, cached through an outage', async () => {
    const { ctx, get } = await setup();
    ctx.market.candles.set('AAPL', example);
    ctx.market.candles.set('ENI.MI', example.slice(0, 2));
    let scan = patternScanSchema.parse((await get('/api/market/patterns')).json());
    expect(scan.failed).toEqual([]);
    expect(
      scan.items.map((item) => [item.symbol, item.signals.length, item.candles.length]),
    ).toEqual([
      ['AAPL', 1, 4],
      ['ENI.MI', 0, 0],
      ['NVDA', 0, 0],
    ]);

    // Cached answers survive an outage.
    ctx.market.failing = true;
    scan = patternScanSchema.parse((await get('/api/market/patterns')).json());
    expect(scan.items.map((item) => item.symbol)).toEqual(['AAPL', 'ENI.MI', 'NVDA']);
    expect(scan.failed).toEqual([]);
  });

  it('lists the symbols Yahoo did not answer for', async () => {
    const { ctx, get } = await setup();
    ctx.market.failing = true;
    const scan = patternScanSchema.parse((await get('/api/market/patterns')).json());
    expect(scan).toEqual({ items: [], failed: ['AAPL', 'ENI.MI', 'NVDA'] });
  });

  it('answers 503 when Yahoo is down and nothing is cached', async () => {
    const { ctx, get } = await setup();
    ctx.market.failing = true;
    expect((await get('/api/market/patterns/AAPL')).statusCode).toBe(503);
  });
});
