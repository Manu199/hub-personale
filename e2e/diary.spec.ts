import { expect, login, test } from './fixtures';

/**
 * Phase 2 acceptance: an entry with category, 2 tags and a flag; found with text search + tag
 * filter; exported as ZIP and imported back without losing anything.
 */
test('diary: write, find, export, delete and re-import an entry', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await login(page);

  // --- Write --------------------------------------------------------------------------------
  await page.goto('/diario/nuova');
  await page.getByLabel('Titolo (facoltativo)').fill('Subnetting IPv4');
  await page.getByRole('combobox', { name: 'Categoria' }).click();
  await page.getByRole('option', { name: 'Cose imparate' }).click();
  await page.getByLabel('Tag', { exact: true }).fill('esame');
  await page.getByLabel('Tag', { exact: true }).press('Enter');
  await page.getByRole('button', { name: 'Importante' }).click();

  const editor = page.getByRole('textbox', { name: 'Testo della voce' });
  await editor.click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('\nLa maschera /24 lascia 254 host utilizzabili. #scuola/reti\n');
  await page.getByRole('button', { name: /^Salva/ }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Subnetting IPv4' })).toBeVisible();
  const entryUrl = page.url();
  await expect(page.getByRole('link', { name: '#esame' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: '#scuola/reti' }).first()).toBeVisible();
  await expect(page.getByText('Importante')).toBeAttached();

  // --- Find with text search + tag filter ----------------------------------------------------
  await page.goto('/diario?tag=scuola%2Freti');
  await page.getByRole('searchbox', { name: 'Cerca nel diario' }).fill('utilizzabil');
  await expect(page).toHaveURL(/q=utilizzabil/);
  await expect(page.getByRole('link', { name: 'Subnetting IPv4' })).toBeVisible();
  await expect(page.locator('mark', { hasText: 'utilizzabili' })).toBeVisible();

  await page.goto('/diario?q=utilizzabil&tag=homelab');
  await expect(page.getByText('Nessuna voce corrisponde ai filtri.')).toBeVisible();

  // --- Export -------------------------------------------------------------------------------
  await page.goto('/diario');
  await page.getByRole('button', { name: 'Altre azioni del diario' }).click();
  await page.getByRole('menuitem', { name: 'Esporta e importa' }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Scarica lo ZIP' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^qg-diario-\d{4}-\d{2}-\d{2}\.zip$/);
  const zipPath = testInfo.outputPath('diario.zip');
  await download.saveAs(zipPath);
  await page.keyboard.press('Escape');

  // --- Delete for good ----------------------------------------------------------------------
  await page.goto(entryUrl);
  await page.getByRole('button', { name: 'Cestina' }).click();
  await expect(page).toHaveURL(/\/diario$/);
  await expect(page.getByText('Il diario è vuoto.')).toBeVisible();
  await page.goto(entryUrl);
  await page.getByRole('button', { name: 'Elimina per sempre' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Elimina per sempre' }).click();
  await expect(page).toHaveURL(/\/diario\/cestino$/);
  // Let the trash list finish loading: leaving mid-request makes WebKit log an aborted fetch.
  await expect(page.getByText('Il cestino è vuoto.')).toBeVisible();
  await page.goto(entryUrl);
  await expect(page.getByText(/Voce non trovata/)).toBeVisible();

  // --- Import and check that nothing was lost ----------------------------------------------
  await page.goto('/diario');
  await page.getByRole('button', { name: 'Altre azioni del diario' }).click();
  await page.getByRole('menuitem', { name: 'Esporta e importa' }).click();
  await page.getByLabel('Archivio ZIP da importare').setInputFiles(zipPath);
  await expect(page.getByRole('status').filter({ hasText: 'Nuove:' })).toContainText('Nuove: 1');
  await page.keyboard.press('Escape');
  // The timeline refreshes after the import: wait for it before leaving the page.
  await expect(page.getByRole('link', { name: 'Subnetting IPv4' })).toBeVisible();

  await page.goto(entryUrl); // same id: the import restored the original entry
  await expect(page.getByRole('heading', { level: 1, name: 'Subnetting IPv4' })).toBeVisible();
  await expect(page.getByRole('link', { name: '#esame' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: '#scuola/reti' }).first()).toBeVisible();
  await expect(page.getByText('La maschera /24 lascia 254 host utilizzabili.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cose imparate' })).toBeVisible();
  await expect(page.getByText('Importante')).toBeAttached();
});
