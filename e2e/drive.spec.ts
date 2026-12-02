import { expect, login, test } from './fixtures';

/** The fake Nextcloud of each project (see playwright.config.ts). */
const nextcloudPort = (projectName: string) => (projectName === 'mobile-safari' ? 4184 : 4183);

/**
 * Phase 4 acceptance (against the in-memory Nextcloud): a multi-chunk upload with progress lands
 * in the right folder; with Nextcloud down the Drive says so and the rest of the site works.
 */
test('drive: upload in chunks, rename, share, and survive Nextcloud going down', async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  await login(page);
  await page.goto('/drive');
  await page.getByRole('button', { name: 'Scuola', exact: true }).click();
  await expect(page).toHaveURL(/path=%2FScuola/);
  // The quick folder does not exist yet: it is created by the first upload.
  await expect(page.getByText(/Impossibile caricare la cartella/)).toBeVisible();

  // 12 MiB: two chunks of the chunked upload v2.
  await page.getByLabel('Scegli i file da caricare').setInputFiles({
    name: 'lezione.bin',
    mimeType: 'application/octet-stream',
    buffer: Buffer.alloc(12 * 1024 * 1024, 7),
  });
  const panel = page.getByRole('region', { name: 'Caricamenti' });
  await expect(panel.getByText('Caricamenti completati')).toBeVisible({ timeout: 30_000 });
  await page.reload();
  const row = page.getByRole('button', { name: /^lezione\.bin/ });
  await expect(row).toBeVisible();
  await expect(row).toContainText('12 MB');

  // Rename through the item menu.
  await page.getByRole('button', { name: 'Azioni per lezione.bin' }).click();
  await page.getByRole('menuitem', { name: 'Rinomina' }).click();
  await page.getByLabel('Nuovo nome').fill('lezione-1.bin');
  await page.getByRole('button', { name: 'Salva' }).click();
  await expect(page.getByRole('button', { name: /^lezione-1\.bin/ })).toBeVisible();

  // Public link.
  await page.getByRole('button', { name: 'Azioni per lezione-1.bin' }).click();
  await page.getByRole('menuitem', { name: 'Condividi' }).click();
  await page.getByRole('button', { name: 'Crea e copia il link' }).click();
  await expect(page.getByRole('textbox', { name: 'Link pubblico' })).toHaveValue(
    /^https:\/\/cloud\.test\/s\//,
  );
  await page.getByRole('button', { name: 'Fatto' }).click();

  // Nextcloud goes down: the Drive says it, the diary still works.
  const control = `http://127.0.0.1:${String(nextcloudPort(testInfo.project.name))}/__control`;
  await page.request.post(`${control}/offline`);
  try {
    await page.reload();
    await expect(page.getByText(/Nextcloud non è raggiungibile/).first()).toBeVisible();
    await page.goto('/diario');
    await expect(page.getByRole('heading', { name: 'Diario', level: 1 })).toBeVisible();
  } finally {
    await page.request.post(`${control}/online`);
  }
});

test('diary: attach a file to an entry and open it', async ({ page }) => {
  await login(page);
  await page.goto('/diario/nuova');
  await page.getByLabel('Titolo (facoltativo)').fill('Gita in montagna');
  await page.getByRole('button', { name: /^Salva/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Gita in montagna' })).toBeVisible();

  await page.getByLabel('Scegli i file da allegare').setInputFiles({
    name: 'appunti.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Rifugio alle 12, ritorno alle 17.'),
  });
  const attachments = page.getByRole('region', { name: /Allegati/ });
  await expect(attachments.getByText('appunti.txt')).toBeVisible();
  const download = attachments.getByRole('link', { name: 'Scarica appunti.txt' });
  const response = await page.request.get((await download.getAttribute('href')) ?? '');
  expect(await response.text()).toBe('Rifugio alle 12, ritorno alle 17.');
  // The upload panel is shared by every page: close it before leaving.
  await page.getByRole('button', { name: 'Chiudi l’elenco dei caricamenti' }).click();
});
