import { expect, goToSection, login, test } from './fixtures';

/**
 * Phase 9 acceptance: the Music page browses the (fake) Navidrome and really plays a song in
 * the browser, through QG's stream proxy, while moving to another page.
 */
test('plays an album from Navidrome and keeps playing across pages', async ({ page }) => {
  await login(page);
  await goToSection(page, 'Musica');
  await expect(page.getByRole('heading', { name: 'Musica', level: 1 })).toBeVisible();

  await page
    .getByRole('list', { name: 'Aggiunti di recente' })
    .getByRole('link', { name: /Riva/ })
    .click();
  await expect(page.getByRole('heading', { name: 'Riva', level: 1 })).toBeVisible();
  await expect(page.getByText('WAV 8 bit/8 kHz').first()).toBeVisible();

  await page.getByRole('button', { name: 'Riproduci', exact: true }).click();
  const bar = page.getByRole('region', { name: 'Lettore musicale' });
  await expect(bar.getByText('Lago di sera')).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Pausa' })).toBeVisible();

  await expect(page.locator('audio')).toHaveAttribute(
    'src',
    '/api/music/stream/song1?quality=original',
  );
  // Playwright's WebKit build has no audio pipeline on every platform: the decoding is checked
  // in Chrome, the player itself in both.
  const decodes = test.info().project.name === 'desktop-chrome';
  if (decodes) {
    // The browser decodes the stream: time moves forward.
    await expect
      .poll(() => page.locator('audio').evaluate((audio: HTMLAudioElement) => audio.currentTime))
      .toBeGreaterThan(0.2);
  }

  // Another page: the player stays and the music goes on.
  await goToSection(page, 'Oggi');
  await expect(bar.getByText(/Lago di sera|Vento/)).toBeVisible();
  if (decodes) {
    await expect
      .poll(() => page.locator('audio').evaluate((audio: HTMLAudioElement) => audio.paused))
      .toBe(false);
  }

  await bar.getByRole('button', { name: 'Pausa' }).click();
  await expect(bar.getByRole('button', { name: 'Riproduci' })).toBeVisible();
});
