import { expect, goToSection, login, test } from './fixtures';

/**
 * Phase 6 acceptance: the Home shows real data from the modules (weather from the fake
 * Open-Meteo, an event captured from the Home, a habit ticked there), and a backup lands on
 * (the fake) Nextcloud. The restore itself is a CLI step, covered by the API tests.
 */
test('home, habits and backup', async ({ page }) => {
  test.setTimeout(90_000);
  await login(page);

  // Weather from the fake Open-Meteo served next to the fake Nextcloud.
  await expect(page.getByText(/Roma/)).toBeVisible();
  // Other tests may add cities below the main one.
  await expect(page.getByRole('link', { name: /^Meteo: 7°/ })).toBeVisible();

  // Quick capture: an event tomorrow evening.
  const capture = page.getByRole('textbox', { name: /Scrivi un appunto/ });
  await capture.fill('e: domani 18-19 Palestra e2e');
  await expect(page.getByText(/Evento «Palestra e2e», .* 18:00–19:00\./)).toBeVisible();
  await page.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect(page.getByText(/Evento aggiunto/)).toBeVisible();
  await expect(capture).toHaveValue('');
  await expect(page.getByText('Palestra e2e')).toBeVisible();

  // A habit, ticked from the Home.
  await goToSection(page, 'Abitudini');
  await page.getByRole('button', { name: 'Nuova abitudine' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nuova abitudine' });
  await dialog.getByLabel('Nome').fill('Meditare');
  await dialog.getByRole('button', { name: 'Icona 🧘' }).click();
  await dialog.getByRole('button', { name: 'Crea' }).click();
  await expect(page.getByText('Abitudine creata.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Meditare' })).toBeVisible();

  await goToSection(page, 'Oggi');
  const tick = page.getByRole('button', { name: 'Segna «Meditare» come fatta' });
  await tick.click();
  await expect(page.getByRole('button', { name: 'Togli il segno a «Meditare»' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByText('1 di 1 completate')).toBeVisible();

  // A manual backup goes to /QG/Backup and can be downloaded back.
  await page.goto('/impostazioni/backup');
  await page.getByRole('button', { name: 'Esegui un backup ora' }).click();
  await expect(page.getByText('Backup salvato su Nextcloud.')).toBeVisible();
  const download = page
    .getByRole('list', { name: 'Backup recenti' })
    .getByRole('link', { name: /^Scarica qg-.*-manuale\.sqlite\.gz$/ });
  await expect(download).toBeVisible();
  const href = await download.getAttribute('href');
  expect(href).toMatch(/^\/api\/drive\/file\?path=%2FQG%2FBackup%2F/);
  const response = await page.request.get(href ?? '');
  expect(response.status()).toBe(200);
  expect((await response.body()).subarray(0, 2)).toEqual(Buffer.from([0x1f, 0x8b]));
});
