import type { Page } from '@playwright/test';
import { totpAt, totpStep } from '../apps/api/src/lib/totp';
import { expect, login, test, TEST_PASSWORD } from './fixtures';

// Turning 2FA on changes the single account for every later test: run it on one project only,
// and switch it off again at the end.
test.skip(({ browserName }) => browserName !== 'chromium', '2FA flow runs on desktop Chrome');

/** Codes are single-use: wait for the next 30-second step before generating another. */
async function waitForNextStep(page: Page, afterStep: number) {
  while (totpStep(Date.now()) <= afterStep) await page.waitForTimeout(500);
}

test('2FA: setup with QR, login with code, recovery code, then disable', async ({ page }) => {
  test.setTimeout(120_000);
  await login(page);
  await page.goto('/impostazioni/sicurezza');

  // --- Setup ------------------------------------------------------------------------------
  await page.getByRole('button', { name: 'Attiva' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Password attuale').fill(TEST_PASSWORD);
  await dialog.getByRole('button', { name: 'Continua' }).click();
  await expect(dialog.getByRole('img', { name: /Codice QR/ })).toBeVisible();
  await dialog.getByText('Non riesci a inquadrarlo?').click();
  const secret = (await dialog.locator('p.font-mono').textContent())?.trim() ?? '';
  expect(secret).toMatch(/^[A-Z2-7]{32}$/);

  let usedStep = totpStep(Date.now());
  await dialog.getByLabel('Codice a 6 cifre').fill(totpAt(secret, Date.now()));
  await dialog.getByRole('button', { name: 'Conferma e attiva' }).click();
  const codeItems = dialog.getByRole('list', { name: 'Codici di recupero' }).getByRole('listitem');
  await expect(codeItems).toHaveCount(10);
  const codes = await codeItems.allTextContents();
  await dialog.getByLabel('Ho salvato i codici in un posto sicuro').check();
  await dialog.getByRole('button', { name: 'Fatto' }).click();
  await expect(page.getByText('Attiva', { exact: true })).toBeVisible();

  // --- Login with the app code --------------------------------------------------------------
  await page.goto('/impostazioni/dispositivi');
  await page.getByRole('button', { name: /\(questo dispositivo\)/ }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Accedi' }).click();
  await expect(page.getByText('Verifica in due passaggi')).toBeVisible();
  await waitForNextStep(page, usedStep);
  usedStep = totpStep(Date.now());
  await page.keyboard.type(totpAt(secret, Date.now()));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Buon/);

  // --- Login with a recovery code -----------------------------------------------------------
  await page.goto('/impostazioni/dispositivi');
  await page.getByRole('button', { name: /\(questo dispositivo\)/ }).click();
  await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Accedi' }).click();
  await page.getByRole('button', { name: 'Usa un codice di recupero' }).click();
  await page.getByLabel('Codice di recupero').fill(codes[0]?.toLowerCase() ?? '');
  await page.getByRole('button', { name: 'Usa il codice' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Buon/);

  await page.goto('/impostazioni/sicurezza');
  await expect(page.getByText('Codici di recupero rimasti: 9 su 10.')).toBeVisible();

  // --- Disable (also restores the account for the other tests) -------------------------------
  await page.getByRole('button', { name: 'Disattiva' }).click();
  await waitForNextStep(page, usedStep);
  const disableDialog = page.getByRole('dialog');
  await disableDialog.getByLabel('Password attuale').fill(TEST_PASSWORD);
  await disableDialog
    .getByLabel("Codice dell'app di autenticazione")
    .fill(totpAt(secret, Date.now()));
  await disableDialog.getByRole('button', { name: 'Disattiva' }).click();
  await expect(page.getByText('Non attiva', { exact: true })).toBeVisible();
});
