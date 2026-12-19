import { afterEach, describe, expect, it } from 'vitest';
import { apiErrorSchema, newsListSchema } from '@qg/shared';
import { createTestApp, login, type TestContext } from './helpers';

const contexts: TestContext[] = [];
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.close();
});

const DAY = 24 * 60 * 60 * 1000;

async function setup() {
  const ctx = await createTestApp();
  contexts.push(ctx);
  const cookies = await login(ctx.app, { remember: true });
  ctx.market.set('ENI.MI', 14.5, 14, 'EUR', 'Eni S.p.A.');
  const ago = (days: number) => new Date(Date.now() - days * DAY);

  const feed = (symbol: string, items: { title: string; link: string; days: number }[]) => {
    const query = new URLSearchParams({ s: symbol, region: 'IT', lang: 'it-IT' }).toString();
    const xml = items
      .map(
        (item) =>
          `<item><title>${item.title}</title><link>${item.link}</link><description>Testo  breve</description><pubDate>${ago(item.days).toUTCString()}</pubDate></item>`,
      )
      .join('');
    ctx.http.page(
      `https://feeds.finance.yahoo.com/rss/2.0/headline?${query}`,
      `<?xml version="1.0"?><rss version="2.0"><channel><title>News</title>${xml}</channel></rss>`,
      { 'Content-Type': 'application/xml' },
    );
  };
  const search = (q: string, items: { title: string; days: number; tickers: string[] }[]) => {
    const query = new URLSearchParams({ q, quotesCount: '0', newsCount: '10' }).toString();
    const news = items.map((item, index) => ({
      title: item.title,
      link: `https://finance.yahoo.com/${encodeURIComponent(q)}/${String(index)}`,
      publisher: 'Zacks',
      providerPublishTime: Math.floor(ago(item.days).getTime() / 1000),
      relatedTickers: item.tickers,
    }));
    ctx.http.page(
      `https://query2.finance.yahoo.com/v1/finance/search?${query}`,
      JSON.stringify({ news }),
      { 'Content-Type': 'application/json' },
    );
  };
  const get = (symbol: string) =>
    ctx.app.inject({ method: 'GET', url: `/api/market/news/${symbol}`, cookies });
  return { ctx, feed, search, get };
}

describe('news of a symbol', () => {
  it('shows only Italian headlines when there are enough, newest first', async () => {
    const { ctx, feed, get } = await setup();
    feed(
      'AAPL',
      [5, 1, 3, 2, 4].map((days) => ({
        title: `L&#8217;azione ${String(days)}`,
        link: `https://it.advfn.com/news/${String(days)}?.tsrc=rss`,
        days,
      })),
    );
    const { news } = newsListSchema.parse((await get('AAPL')).json());
    expect(news.map((item) => item.title)).toEqual(
      [1, 2, 3, 4, 5].map((n) => `L’azione ${String(n)}`),
    );
    expect(news[0]).toMatchObject({
      url: 'https://it.advfn.com/news/1',
      source: 'advfn.com',
      summary: 'Testo breve',
      language: 'it',
    });
    // Cached: a second visit does not ask Yahoo again.
    const asked = ctx.http.requests.length;
    await get('AAPL');
    expect(ctx.http.requests.length).toBe(asked);
    expect(ctx.http.to('query2.finance.yahoo.com')).toHaveLength(0);
  });

  it('adds English articles found by company name, dropping unrelated ones and unsafe links', async () => {
    const { feed, search, get } = await setup();
    feed('ENI.MI', [
      { title: 'Eni firma un accordo', link: 'https://it.advfn.com/news/1', days: 3 },
      { title: 'Link pericoloso', link: 'javascript:alert(1)', days: 1 },
    ]);
    search('ENI.MI', []);
    search('Eni S.p.A.', [
      { title: 'Eni buys solar plants', days: 2, tickers: ['E'] },
      { title: 'Senior care stocks', days: 1, tickers: ['XYZ'] },
    ]);
    const { news } = newsListSchema.parse((await get('ENI.MI')).json());
    expect(news.map((item) => [item.title, item.language])).toEqual([
      ['Eni buys solar plants', 'en'],
      ['Eni firma un accordo', 'it'],
    ]);
  });

  it('answers 503 in Italian when Yahoo is down, and an empty list when there is no news', async () => {
    const { ctx, feed, search, get } = await setup();
    feed('VWCE.DE', []);
    search('VWCE.DE', []);
    const empty = await get('VWCE.DE');
    expect(newsListSchema.parse(empty.json())).toEqual({ news: [] });

    ctx.http.unreachable('feeds.finance.yahoo.com');
    ctx.http.unreachable('query2.finance.yahoo.com');
    const down = await get('AAPL');
    expect(down.statusCode).toBe(503);
    expect(apiErrorSchema.parse(down.json()).error.message).toMatch(/notizie non risponde/);
  });
});
