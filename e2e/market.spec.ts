import type { Page } from '@playwright/test';
import { expect, goToSection, login, test } from './fixtures';

/**
 * The Markets page without external data (prices come from Yahoo/Finnhub, covered by the API
 * tests with a fake provider): exchange hours from the local calendar, empty states, the live
 * stream answering, the disclaimer.
 */
test('markets: exchange hours, empty states and the live stream', async ({ page }) => {
  await login(page);
  await goToSection(page, 'Mercati');
  await expect(page.getByRole('heading', { name: 'Mercati', level: 1 })).toBeVisible();
  const exchanges = page.getByRole('list', { name: 'Stato delle borse' });
  await expect(exchanges.getByText('Wall Street')).toBeVisible();
  await expect(exchanges.getByText('Borsa Italiana')).toBeVisible();
  await expect(exchanges.getByText('Xetra')).toBeVisible();
  await expect(page.getByText('La lista è vuota.')).toBeVisible();
  await expect(page.getByText(/non costituiscono consulenza finanziaria/)).toBeVisible();

  await page.getByRole('tab', { name: 'Portafoglio' }).click();
  await expect(page.getByText(/Nessuna posizione/)).toBeVisible();
  await page.getByRole('tab', { name: 'Avvisi' }).click();
  await expect(page.getByText('Nessun avviso.')).toBeVisible();

  // The Server-Sent Events stream answers with an initial (empty) quotes event.
  const firstEvent = await page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const source = new EventSource('/api/stream');
        source.addEventListener('quotes', (event) => {
          source.close();
          resolve(String(event.data));
        });
        setTimeout(() => {
          source.close();
          reject(new Error('no event'));
        }, 5000);
      }),
  );
  expect(JSON.parse(firstEvent)).toEqual({ quotes: [] });
});

// The service worker would fetch past the fake answers.
test.use({ serviceWorkers: 'block' });

test('symbol page: the chart moves with every trade', async ({ page }) => {
  await fakeMarket(page);
  await login(page);
  await page.goto('/mercati/BTC-USD');
  const chart = page.getByRole('region', { name: 'Grafico' });
  await chart
    .getByRole('radio', { name: '1G' })
    .or(chart.getByText('1G', { exact: true }))
    .click();
  // Measured from the previous close, 100.
  await expect(chart.getByText('+10,00 (+10,00%)')).toBeVisible();
  const dot = chart.locator('.qg-live');
  const height = async () => (await dot.boundingBox())?.y ?? 0;
  await expect(dot).toBeVisible();
  const before = await height();

  await trade(page, 104);
  await expect(chart.getByText('+4,00 (+4,00%)')).toBeVisible();
  // The last point is lower on the chart: no new request, the page did it by itself.
  await expect.poll(height).toBeGreaterThan(before + 5);
});

/** A followed crypto with a day of prices, and a live stream driven by `trade`. */
async function fakeMarket(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const listeners: ((event: { data: string }) => void)[] = [];
    Object.assign(window, {
      EventSource: class {
        addEventListener(_: string, listener: (event: { data: string }) => void) {
          listeners.push(listener);
        }
        close() {
          listeners.length = 0;
        }
      },
      pushQuotes: (data: string) => {
        for (const listener of listeners) listener({ data });
      },
    });
  });
  const now = Math.floor(Date.now() / 1000);
  const start = now - (now % 300) - 119 * 300;
  const wave = (index: number) => 105 + 4 * Math.sin(index / 9) + Math.sin(index * 1.7);
  const points = Array.from({ length: 120 }, (_, index) => {
    const [open, close] = [wave(index - 1), index === 119 ? 110 : wave(index)];
    const [high, low] = [Math.max(open, close) + 0.6, Math.min(open, close) - 0.6];
    return { time: start + index * 300, open, high, low, close };
  });
  await page.route('**/api/market/quotes/BTC-USD', (route) =>
    route.fulfill({ json: quoteOf(110) }),
  );
  await page.route('**/api/market/history/BTC-USD?*', (route) =>
    route.fulfill({
      json: {
        symbol: 'BTC-USD',
        range: new URL(route.request().url()).searchParams.get('range'),
        currency: 'USD',
        points,
      },
    }),
  );
}

function quoteOf(price: number) {
  return {
    symbol: 'BTC-USD',
    price,
    previousClose: 100,
    change: price - 100,
    changePercent: price - 100,
    currency: 'USD',
    marketState: 'open',
    provider: 'finnhub',
    delayed: false,
    asOf: new Date().toISOString(),
    stale: false,
  };
}

async function trade(page: Page, price: number): Promise<void> {
  await page.evaluate(
    (data) => {
      (window as unknown as { pushQuotes: (data: string) => void }).pushQuotes(data);
    },
    JSON.stringify({ quotes: [quoteOf(price)] }),
  );
}
