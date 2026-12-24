import { test as base, expect, type ConsoleMessage, type Page } from '@playwright/test';
import { TEST_PASSWORD } from '../apps/api/test/fixtures';

export { expect };
export { TEST_PASSWORD };

let ipCounter = 0;

/**
 * Every test gets its own fake client IP (see playwright.config.ts) and fails on any console
 * error: CSP violations and runtime crashes show up there.
 */
export const test = base.extend<{ consoleErrors: string[] }>({
  extraHTTPHeaders: async ({ extraHTTPHeaders }, use, testInfo) => {
    ipCounter += 1;
    const ip = `10.${String(testInfo.workerIndex % 250)}.${String(Math.floor(ipCounter / 250))}.${String((ipCounter % 250) + 1)}`;
    await use({ ...extraHTTPHeaders, 'x-forwarded-for': ip });
  },
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (message: ConsoleMessage) => {
        // Failed API calls (401 before login, 429 when locked, 503 while Nextcloud is down)
        // and network errors while offline are expected in some tests.
        const expected = /status of (4\d\d|503)|ERR_INTERNET_DISCONNECTED/.test(message.text());
        if (message.type() === 'error' && !expected) {
          errors.push(`${message.text()} ${message.location().url}`);
        }
      });
      page.on('pageerror', (error) => {
        // WebKit reports this harmless notice when a layout (the calendar grid) resizes inside
        // a ResizeObserver callback; it is not an application error.
        if (error.message.includes('ResizeObserver loop')) return;
        // WebKit reports the app's own API requests still in flight when the test navigates
        // away (page.goto) as an "access control" failure; the page is already gone.
        if (/localhost:\d+\/api\/\S+ due to access control checks/.test(error.message)) return;
        errors.push(error.message);
      });
      await use(errors);
      expect(errors, 'console errors').toEqual([]);
    },
    { auto: true },
  ],
});

/** Logs in through the real form. */
export async function login(page: Page, options: { remember?: boolean } = {}) {
  await page.goto('/login');
  await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
  if (options.remember) await page.getByLabel('Ricordami su questo dispositivo').check();
  await page.getByRole('button', { name: 'Accedi' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    /Buongiorno|Buon pomeriggio|Buonasera|Buonanotte/,
  );
}

/**
 * Clicks a link in whichever navigation is visible (sidebar on desktop, bottom bar on phones,
 * where the less used sections are under "Altro").
 */
export async function goToSection(page: Page, name: string) {
  const link = page
    .getByRole('navigation', { name: 'Sezioni' })
    .getByRole('link', { name, exact: true })
    .locator('visible=true')
    .first();
  if ((await link.count()) === 0) {
    await page.getByRole('button', { name: 'Altro' }).click();
    await page
      .getByRole('dialog', { name: 'Altre sezioni' })
      .getByRole('link', { name, exact: true })
      .click();
    return;
  }
  await link.click();
}
