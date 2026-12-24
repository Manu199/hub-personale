import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Quote } from '@qg/shared';
import { jsonResponse, loggedInApi, renderRoute } from '@/test/render';
import { formatPrice } from './format';
import { QuotePrice } from './quote-parts';

function quote(overrides: Partial<Quote> = {}): Quote {
  return {
    symbol: 'AAPL',
    price: 201.35,
    previousClose: 190,
    change: 11.35,
    changePercent: 5.9737,
    currency: 'USD',
    marketState: 'open',
    provider: 'finnhub',
    delayed: false,
    asOf: '2026-12-02T15:00:00.000Z',
    stale: false,
    ...overrides,
  };
}

const STATUS = {
  realtime: true,
  exchanges: [
    { exchange: 'US', label: 'Wall Street', state: 'open', detail: 'Chiude alle 22:00' },
    { exchange: 'MIL', label: 'Borsa Italiana', state: 'closed', detail: 'Apre domani alle 09:00' },
  ],
};

describe('QuotePrice', () => {
  it('flashes green when the price goes up and red when it goes down', () => {
    const { rerender } = render(<QuotePrice quote={quote({ price: 100 })} />);
    const price = (text: string) => screen.getByText(text).closest('.qg-tick');
    expect(price('100,00 $')?.className).not.toMatch(/is-(up|down)/);
    rerender(<QuotePrice quote={quote({ price: 101 })} />);
    expect(price('101,00 $')).toHaveClass('is-up');
    rerender(<QuotePrice quote={quote({ price: 99.5 })} />);
    expect(price('99,50 $')).toHaveClass('is-down');
  });

  it('does not roll the number in when moves follow each other closely', () => {
    const at = (time: string, value: number) =>
      quote({ price: value, asOf: `2026-10-01T15:00:${time}Z` });
    const { rerender } = render(<QuotePrice quote={at('00.000', 100)} />);
    const price = (text: string) => screen.getByText(text).closest('.qg-tick');
    rerender(<QuotePrice quote={at('01.000', 101)} />);
    expect(price('101,00 $')).not.toHaveClass('is-quick');
    rerender(<QuotePrice quote={at('01.250', 102)} />);
    expect(price('102,00 $')).toHaveClass('is-up', 'is-quick');
    rerender(<QuotePrice quote={at('04.000', 101)} />);
    expect(price('101,00 $')).not.toHaveClass('is-quick');
  });
});

describe('formatPrice', () => {
  // Intl puts a no-break space before the currency symbol.
  const price = (value: number, currency: string) =>
    formatPrice(value, currency).replaceAll(String.fromCharCode(0xa0), ' ');

  it('uses symbols and Italian decimals', () => {
    expect(price(201.35, 'USD')).toBe('201,35 $');
    expect(price(14.5, 'EUR')).toBe('14,50 €');
    expect(price(3.1234, 'EUR')).toBe('3,1234 €');
    expect(price(120, 'GBp')).toBe('120,00 GBp');
  });
});

describe('markets page', () => {
  it('lists the watchlist with prices, change and real-time / delayed / stale badges', async () => {
    loggedInApi({
      'GET /api/market/status': jsonResponse(STATUS),
      'GET /api/market/watchlist': jsonResponse({
        items: [
          {
            symbol: 'AAPL',
            name: 'Apple Inc.',
            exchange: 'NasdaqGS',
            currency: 'USD',
            sortOrder: 0,
            quote: quote(),
          },
          {
            symbol: 'ENI.MI',
            name: 'Eni S.p.A.',
            exchange: 'Milan',
            currency: 'EUR',
            sortOrder: 1,
            quote: quote({
              symbol: 'ENI.MI',
              price: 14.5,
              change: -0.2,
              changePercent: -1.36,
              currency: 'EUR',
              provider: 'yahoo',
              delayed: true,
              marketState: 'closed',
            }),
          },
          {
            symbol: 'VWCE.DE',
            name: 'Vanguard FTSE All-World',
            exchange: 'XETRA',
            currency: 'EUR',
            sortOrder: 2,
            quote: quote({
              symbol: 'VWCE.DE',
              price: 170,
              currency: 'EUR',
              provider: 'yahoo',
              delayed: true,
              stale: true,
            }),
          },
        ],
      }),
      'GET /api/market/sparklines': jsonResponse({ sparklines: { AAPL: [1, 2, 3] } }),
    });
    renderRoute('/mercati');
    const apple = (await screen.findByRole('link', { name: /^AAPL/ })).closest('li') as HTMLElement;
    expect(within(apple).getByText('201,35 $')).toBeInTheDocument();
    expect(within(apple).getByText('+11,35 (+5,97%)')).toBeInTheDocument();
    expect(within(apple).getByText('Tempo reale')).toBeInTheDocument();
    const eni = screen.getByRole('link', { name: /^ENI\.MI/ }).closest('li') as HTMLElement;
    expect(within(eni).getByText('Ritardato')).toBeInTheDocument();
    expect(within(eni).getByText('Chiuso')).toBeInTheDocument();
    expect(within(eni).getByText('-0,20 (-1,36%)')).toBeInTheDocument();
    const vwce = screen.getByRole('link', { name: /^VWCE\.DE/ }).closest('li') as HTMLElement;
    expect(within(vwce).getByText('Non aggiornato')).toBeInTheDocument();
    expect(screen.getByText('Chiude alle 22:00')).toBeInTheDocument();
    expect(screen.getByText(/non costituiscono consulenza finanziaria/)).toBeInTheDocument();
  });

  it('offers the commodities with one tap, marking the ones already tracked', async () => {
    loggedInApi({
      'GET /api/market/status': jsonResponse(STATUS),
      'GET /api/market/watchlist': jsonResponse({
        items: [
          {
            symbol: 'GC=F',
            name: 'Oro',
            exchange: 'COMEX',
            currency: 'USD',
            sortOrder: 0,
            quote: quote({ symbol: 'GC=F', price: 3733.7, provider: 'yahoo', delayed: true }),
          },
        ],
      }),
      'GET /api/market/sparklines': jsonResponse({ sparklines: {} }),
    });
    renderRoute('/mercati');
    await screen.findByRole('link', { name: /^GC=F/ });
    await userEvent.click(screen.getByRole('button', { name: 'Aggiungi titolo' }));
    const dialog = await screen.findByRole('dialog', { name: 'Aggiungi un titolo' });
    expect(within(dialog).getByRole('button', { name: 'Oro, già nella lista' })).toBeDisabled();
    const silver = within(dialog).getByRole('button', { name: 'Aggiungi Argento' });
    expect(silver).toBeEnabled();
    expect(silver).toHaveTextContent('USD per oncia');
    expect(within(dialog).getByRole('button', { name: 'Aggiungi Petrolio Brent' })).toBeEnabled();
  });

  it('shows the portfolio totals in euro', async () => {
    loggedInApi({
      'GET /api/market/status': jsonResponse(STATUS),
      'GET /api/market/portfolio': jsonResponse({
        positions: [
          {
            id: 1,
            symbol: 'AAPL',
            name: 'Apple Inc.',
            quantity: '10',
            avgPrice: '150',
            currency: 'USD',
            note: '',
            price: '200',
            marketValue: '2000.00',
            marketValueEur: '1600.00',
            costEur: '1200.00',
            dayChangeEur: '80.00',
            totalPlEur: '400.00',
            totalPlPercent: '33.33',
            quote: quote(),
          },
        ],
        totals: {
          marketValueEur: '1600.00',
          costEur: '1200.00',
          dayChangeEur: '80.00',
          totalPlEur: '400.00',
          totalPlPercent: '33.33',
          missing: 0,
        },
        fx: { date: '2026-12-01', rates: { USD: 1.25, EUR: 1 } },
      }),
    });
    renderRoute('/mercati?tab=portafoglio');
    const totals = await screen.findByRole('region', { name: 'Totali' });
    expect(within(totals).getAllByText('1600,00 €').length).toBeGreaterThan(0);
    expect(within(totals).getByText('+80,00 €')).toBeInTheDocument();
    expect(within(totals).getByText('+400,00 € (33,33%)')).toBeInTheDocument();
    expect(screen.getByText(/cambi di riferimento BCE/)).toBeInTheDocument();
  });
});
