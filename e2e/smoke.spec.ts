import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';

/** Fails the test on any console error: CSP violations and runtime crashes show up there. */
function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message: ConsoleMessage) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

test('the root opens the system status with live data from the API', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto('/');

  await expect(page).toHaveURL(/\/sistema$/);
  await expect(page).toHaveTitle('Quartier Generale');
  await expect(page.getByRole('heading', { name: 'Stato del sistema' })).toBeVisible();
  await expect(page.getByText('Operativo')).toBeVisible();
  await expect(page.getByText('Produzione')).toBeVisible();
  await expect(page.getByText('0000_init')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the theme choice survives a reload without a flash of the wrong theme', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto('/sistema');
  await page.getByRole('button', { name: 'Tema scuro' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);

  await page.reload();
  // theme-init.js runs before the app: the class is there as soon as the DOM is.
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.getByRole('button', { name: 'Tema scuro' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(errors).toEqual([]);
});

test('unknown pages show the Italian 404 and lead back home', async ({ page }) => {
  await page.goto('/pagina-che-non-esiste');
  await expect(page.getByRole('heading', { name: 'Pagina non trovata' })).toBeVisible();
  await page.getByRole('link', { name: /Torna all/ }).click();
  await expect(page).toHaveURL(/\/sistema$/);
});

test('the server sends the security headers on the SPA too', async ({ request }) => {
  const res = await request.get('/sistema');
  expect(res.status()).toBe(200);
  const headers = res.headers();
  expect(headers['content-security-policy']).toContain("script-src 'self'");
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['x-robots-tag']).toContain('noindex');
});

test('the layout fits the screen without horizontal scrolling', async ({ page }) => {
  await page.goto('/sistema');
  await expect(page.getByText('Operativo')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
