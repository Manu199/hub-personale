import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { jsonResponse, loggedInApi, renderRoute } from '@/test/render';

const base = {
  'GET /api/market/watchlist': jsonResponse({ items: [] }),
  'GET /api/market/quotes/ENI.MI': jsonResponse({
    symbol: 'ENI.MI',
    price: 14.5,
    previousClose: 14,
    change: 0.5,
    changePercent: 3.57,
    currency: 'EUR',
    marketState: 'open',
    provider: 'yahoo',
    delayed: true,
    asOf: '2026-12-02T15:00:00.000Z',
    stale: false,
  }),
  'GET /api/market/history/ENI.MI': jsonResponse({
    symbol: 'ENI.MI',
    range: '1mo',
    currency: 'EUR',
    points: [],
  }),
  'GET /api/market/alerts': jsonResponse({ alerts: [] }),
};

describe('news on the symbol page', () => {
  it('lists the headlines as links to the articles', async () => {
    loggedInApi({
      ...base,
      'GET /api/market/news/ENI.MI': jsonResponse({
        news: [
          {
            title: 'Eni firma un accordo',
            url: 'https://it.advfn.com/news/1',
            source: 'advfn.com',
            summary: 'Fornitura di gas.',
            publishedAt: '2026-12-02T10:00:00.000Z',
            language: 'it',
          },
          {
            title: 'Eni buys solar plants',
            url: 'https://finance.yahoo.com/2',
            source: 'Zacks',
            summary: '',
            publishedAt: '2026-12-01T10:00:00.000Z',
            language: 'en',
          },
        ],
      }),
    });
    renderRoute('/mercati/ENI.MI');
    const section = await screen.findByRole('region', { name: 'Ultime notizie' });
    const italian = await within(section).findByRole('link', { name: /Eni firma un accordo/ });
    expect(italian).toHaveAttribute('href', 'https://it.advfn.com/news/1');
    expect(italian).toHaveAttribute('target', '_blank');
    expect(italian).not.toHaveTextContent('in inglese');
    expect(within(section).getByRole('link', { name: /solar plants/ })).toHaveTextContent(
      'in inglese',
    );
  });

  it('says when there is no news', async () => {
    loggedInApi({ ...base, 'GET /api/market/news/ENI.MI': jsonResponse({ news: [] }) });
    renderRoute('/mercati/ENI.MI');
    expect(await screen.findByText('Nessuna notizia recente per ENI.MI.')).toBeInTheDocument();
  });
});
