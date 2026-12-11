import { expect, login, test } from './fixtures';

test('the web app manifest makes the site installable', async ({ page, request }) => {
  await page.goto('/login');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBe('/manifest.webmanifest');

  const res = await request.get('/manifest.webmanifest');
  expect(res.status()).toBe(200);
  const manifest = (await res.json()) as {
    name: string;
    short_name: string;
    display: string;
    start_url: string;
    icons: { sizes: string; purpose?: string }[];
  };
  expect(manifest).toMatchObject({
    name: 'QG · Quartier Generale',
    short_name: 'QG',
    display: 'standalone',
    start_url: '/',
  });
  expect(manifest.icons.map((icon) => icon.sizes)).toEqual(
    expect.arrayContaining(['192x192', '512x512']),
  );
  expect(manifest.icons.some((icon) => icon.purpose === 'maskable')).toBe(true);

  for (const icon of [
    '/icons/icon-light-192.png',
    '/icons/icon-light-512.png',
    '/icons/apple-touch-icon-light.png',
  ]) {
    const iconRes = await request.get(icon);
    expect(iconRes.status(), icon).toBe(200);
    expect(iconRes.headers()['content-type']).toBe('image/png');
  }
});

test('the service worker caches the app shell, never the API, and works offline', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'service worker offline mode is checked in Chromium');
  await login(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // The first load registers the worker; from the next navigation it controls the page.
  await page.reload();
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  const cachedUrls = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) urls.push(new URL(request.url).pathname);
    }
    return urls;
  });
  expect(cachedUrls).toContain('/index.html');
  expect(cachedUrls.some((url) => url.startsWith('/api/'))).toBe(false);

  await context.setOffline(true);
  await page.goto('/impostazioni/aspetto');
  // The app shell comes from the cache; without network the session cannot be checked, and
  // the page says so instead of showing a browser error.
  await expect(page.getByText(/Sei offline/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Riprova' })).toBeVisible();

  await context.setOffline(false);
  await page.getByRole('button', { name: 'Riprova' }).click();
  await expect(page.getByRole('radio', { name: /Scuro/ })).toBeVisible();
});
