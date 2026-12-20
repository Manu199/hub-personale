import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { jsonResponse, loggedInApi, renderRoute } from '@/test/render';

const candles = [
  { date: '2026-12-17', open: 274.8, high: 280.4, low: 268.9, close: 273.25 },
  { date: '2026-12-16', open: 270.35, high: 277.85, low: 268.8, close: 275.65 },
  { date: '2026-12-15', open: 265, high: 273.8, low: 264.95, close: 269.75 },
  { date: '2026-12-14', open: 264.9, high: 272.2, low: 264.65, close: 270.35 },
];
const signal = { id: '3dr-ribassista', name: 'Setup ribassista 3DR', action: 'SELL', level: 268.9 };

describe('candlestick patterns', () => {
  it('lists only the symbols of the list with a pattern, and those without data', async () => {
    loggedInApi({
      'GET /api/market/status': jsonResponse({ exchanges: [], realtime: false }),
      'GET /api/market/patterns': jsonResponse({
        items: [
          { symbol: 'AAPL', name: 'Apple Inc.', currency: 'USD', candles, signals: [signal] },
          { symbol: 'ENI.MI', name: 'Eni S.p.A.', currency: 'EUR', candles, signals: [] },
        ],
        failed: ['NVDA'],
      }),
    });
    renderRoute('/mercati?tab=segnali');
    const link = await screen.findByRole('link', { name: /AAPL/ });
    expect(link).toHaveAttribute('href', '/mercati/AAPL');
    expect(link).toHaveTextContent('SELL');
    expect(link).toHaveTextContent('Setup ribassista 3DR');
    expect(link).toHaveTextContent('268,90 $');
    expect(screen.queryByRole('link', { name: /ENI\.MI/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Dati non disponibili per NVDA/)).toBeInTheDocument();
  });

  it('shows the last closed session on the symbol page', async () => {
    loggedInApi({
      'GET /api/market/watchlist': jsonResponse({ items: [] }),
      'GET /api/market/alerts': jsonResponse({ alerts: [] }),
      'GET /api/market/news/AAPL': jsonResponse({ news: [] }),
      'GET /api/market/patterns/AAPL': jsonResponse({
        symbol: 'AAPL',
        name: 'Apple Inc.',
        currency: 'USD',
        candles,
        signals: [],
      }),
    });
    renderRoute('/mercati/AAPL');
    const section = await screen.findByRole('region', { name: 'Pattern candele' });
    expect(
      await within(section).findByText("Nessun pattern nell'ultima seduta."),
    ).toBeInTheDocument();
    expect(within(section).getByText(/Ultima seduta chiusa/)).toHaveTextContent('17 dic 2026');
  });
});
