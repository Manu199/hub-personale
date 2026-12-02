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
