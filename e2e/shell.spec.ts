import { expect, goToSection, login, test } from './fixtures';

test('the shell adapts to the screen: sidebar on desktop, bottom bar on phones', async ({
  page,
  isMobile,
}) => {
  await login(page);
  const sidebar = page.locator('aside');
  if (isMobile) {
    await expect(sidebar).toBeHidden();
    await expect(page.locator('nav.fixed')).toBeVisible();
  } else {
    await expect(sidebar).toBeVisible();
    await expect(page.locator('nav.fixed')).toBeHidden();
  }

  await goToSection(page, 'Impostazioni');
  await expect(page).toHaveURL(/\/impostazioni\/sicurezza$/);
  await expect(page.getByRole('heading', { name: 'Impostazioni', level: 1 })).toBeVisible();

  for (const section of ['Dispositivi', 'Registro accessi', 'Aspetto', 'Sistema']) {
    await page
      .getByRole('navigation', { name: 'Sezioni delle impostazioni' })
      .getByRole('link', { name: section })
      .click();
    await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
  }
  await expect(page.getByText('Operativo')).toBeVisible();
});

test('no page scrolls horizontally', async ({ page }) => {
  await login(page);
  for (const url of [
    '/',
    '/impostazioni/sicurezza',
    '/impostazioni/dispositivi',
    '/impostazioni/accessi',
    '/impostazioni/sistema',
  ]) {
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, url).toBeLessThanOrEqual(0);
  }
});

test('the theme choice survives a reload without a flash', async ({ page }) => {
  await login(page);
  await page.goto('/impostazioni/aspetto');
  await page.getByRole('radio', { name: /Scuro/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(6, 7, 7)');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(6, 7, 7)');
  await expect(page.getByRole('radio', { name: /Scuro/ })).toHaveAttribute('aria-checked', 'true');

  // «Sabbia»: applied before React too, with its own browser bar colour.
  await page.getByRole('radio', { name: /Sabbia/ }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'sand');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(227, 215, 193)');
  await expect(page.locator('meta[name="theme-color"][media="all"]')).toHaveAttribute(
    'content',
    '#E3D7C1',
  );
});

test('keyboard shortcuts: g i opens the settings, ? lists the shortcuts', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'no physical keyboard on phones');
  await login(page);
  await page.keyboard.press('g');
  await page.keyboard.press('i');
  await expect(page).toHaveURL(/\/impostazioni\/sicurezza$/);
  await page.keyboard.press('Shift+?');
  await expect(page.getByRole('dialog', { name: 'Scorciatoie da tastiera' })).toBeVisible();
});

test('unknown pages show the Italian 404', async ({ page }) => {
  await login(page);
  await page.goto('/pagina-che-non-esiste');
  await expect(page.getByRole('heading', { name: 'Pagina non trovata' })).toBeVisible();
});

test('the server sends the security headers on the SPA too', async ({ request }) => {
  const res = await request.get('/login');
  expect(res.status()).toBe(200);
  const headers = res.headers();
  expect(headers['content-security-policy']).toContain("script-src 'self'");
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['x-robots-tag']).toContain('noindex');
});
