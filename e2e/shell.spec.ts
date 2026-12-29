import type { Page } from '@playwright/test';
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

test('the «Clear Glass» style: before React too, floating bars, nothing wider than the screen', async ({
  page,
  isMobile,
}) => {
  await login(page);
  await page.goto('/impostazioni/aspetto');
  await page.getByRole('radio', { name: /Clear Glass/ }).click();
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-style', 'glass');
  await expect(page.getByRole('radio', { name: /Clear Glass/ })).toBeChecked();
  for (const url of ['/', '/calendario', '/attivita', '/mercati', '/impostazioni/aspetto']) {
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, url).toBeLessThanOrEqual(0);
  }
  if (isMobile) {
    // The header is drawn over the page: the title must start below it.
    const header = await page.locator('.qg-header').boundingBox();
    const title = await page.getByRole('heading', { level: 1 }).boundingBox();
    expect(title?.y ?? 0).toBeGreaterThanOrEqual((header?.y ?? 0) + (header?.height ?? 0));
    // The dock floats: air on every side.
    const dock = await page.locator('.qg-dock').boundingBox();
    expect(dock?.x ?? 0).toBeGreaterThan(5);
    // Icons only, still announced by name; the circle is not on the <svg>, or Safari cuts it.
    const diary = page.locator('.qg-dock').getByRole('link', { name: 'Diario' });
    expect((await diary.locator('.qg-dock-label').boundingBox())?.width).toBeLessThanOrEqual(1);
    await expect(diary.locator('svg')).toHaveCSS('border-top-left-radius', '0px');
  }
  await page.getByRole('radio', { name: /Classico/ }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-style', 'glass');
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

/** A finger on the title, moved in small steps; Playwright has no swipe of its own. */
function touch(page: Page) {
  const finger = (type: string, x: number, y = 90) =>
    page.evaluate(
      ([name, clientX, clientY]) => {
        document.querySelector('.qg-page h1')?.dispatchEvent(
          new PointerEvent(name, {
            bubbles: true,
            pointerId: 7,
            isPrimary: true,
            pointerType: 'touch',
            clientX,
            clientY,
          }),
        );
      },
      [type, x, y] as const,
    );
  const drag = async (from: number, to: number) => {
    await finger('pointerdown', from);
    for (let step = 1; step <= 8; step += 1) {
      await finger('pointermove', from + ((to - from) * step) / 8);
      await page.waitForTimeout(20);
    }
  };
  return { finger, drag };
}

test('phone: a swipe holds the next page beside the current one', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'swipes are only on phones');
  await login(page);
  const greeting = page.getByRole('heading', {
    level: 1,
    name: /Buongiorno|Buon pomeriggio|Buonasera|Buonanotte/,
  });
  const pages = page.locator('.qg-page');
  const { finger, drag } = touch(page);

  // The Diary shows up next to the Home while the finger is still down.
  await drag(320, 230);
  await expect(pages).toHaveCount(2);
  await expect(page.locator('.qg-page h1', { hasText: 'Diario' })).toBeInViewport();
  await expect(greeting).toBeInViewport();
  // Let go after a pause and before the middle: back to the Home.
  await page.waitForTimeout(150);
  await finger('pointerup', 230);
  await expect(pages).toHaveCount(1);
  await expect(page).toHaveURL('/');
  await expect(greeting).toBeInViewport();

  // Past the middle: the Diary stays. Its page is not «loaded»: no bar at the top.
  await page.locator('.qg-topbar').waitFor({ state: 'detached' });
  const home = pages.first();
  await home.evaluate((element) => {
    element.scrollTop = 40;
  });
  await drag(340, 60);
  await expect(page.locator('.qg-topbar')).toHaveCount(0);
  await page.waitForTimeout(150);
  await finger('pointerup', 60);
  await expect(pages).toHaveCount(1);
  await expect(page).toHaveURL('/diario');
  await expect(page.getByRole('heading', { level: 1, name: 'Diario' })).toBeInViewport();

  // And back, from the left.
  await drag(60, 340);
  await expect(page.locator('.qg-topbar')).toHaveCount(0);
  await finger('pointerup', 340);
  await expect(page).toHaveURL('/');
  await expect(pages).toHaveCount(1);
  await expect(greeting).toBeInViewport();
  // Where it was left, not from the top again.
  await expect.poll(() => pages.first().evaluate((element) => element.scrollTop)).toBe(40);
});

test('phone: the page left by a swipe does not come in again', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'swipes are only on phones');
  // The other tests run without animations: here they are what is checked.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await login(page);
  const { finger, drag } = touch(page);
  const pages = page.locator('.qg-page');
  const entrances = (title: RegExp) =>
    page.evaluate(
      ([source]) => {
        const leaving = [...document.querySelectorAll('.qg-page')].find((element) =>
          new RegExp(source).test(element.querySelector('h1')?.textContent ?? ''),
        );
        return (leaving?.getAnimations({ subtree: true }) ?? []).filter(
          (animation) =>
            animation instanceof CSSAnimation &&
            animation.animationName === 'qg-fade-up' &&
            animation.playState === 'running',
        ).length;
      },
      [title.source] as const,
    );
  const greeting = /^Buon/;

  await expect(page.locator('.qg-page h1')).toHaveText(greeting);
  await page.waitForTimeout(1200);
  await drag(320, 230);
  await expect(pages).toHaveCount(2);
  expect(await entrances(greeting)).toBe(0);
  await page.waitForTimeout(150);
  await finger('pointerup', 230);
  await expect(pages).toHaveCount(1);

  // The other way round: the Diary beside the Home, then taken back.
  await page.goto('/diario');
  await expect(page.locator('.qg-page h1')).toHaveText('Diario');
  await page.waitForTimeout(1200);
  await drag(60, 150);
  await page.waitForTimeout(150);
  await finger('pointerup', 150);
  await expect(page).toHaveURL('/diario');
  await expect(pages).toHaveCount(1);
  expect(await entrances(/Diario/)).toBe(0);
});

test('phone: the new entry button stays on screen while the diary scrolls', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'the floating button is only on phones');
  await login(page);
  await page.goto('/diario');
  const button = page.locator('.qg-fab');
  await expect(button).toBeInViewport();
  const y = async (element: typeof button) => Math.round((await element.boundingBox())?.y ?? -1);
  const top = () => y(button);
  const before = await top();
  // Low on the screen, but above the tab bar.
  const bar = await y(page.locator('nav').last());
  expect(before + 56).toBeLessThanOrEqual(bar);
  expect(before + 56).toBeGreaterThan(bar - 60);

  // A long diary.
  await button.evaluate((element) => {
    const long = document.createElement('div');
    long.style.cssText = 'height: 3000px; flex-shrink: 0';
    element.before(long);
  });
  expect(await top()).toBe(before);
  await page.locator('.qg-page').evaluate((element) => {
    element.scrollTop = 900;
  });
  await expect.poll(top).toBe(before);
  await button.click();
  await expect(page).toHaveURL('/diario/nuova');
});
