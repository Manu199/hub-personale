import { expect, login, test } from './fixtures';

/**
 * A Home profile of its own for a screen: its link opens without a login, shows only the chosen
 * boxes and stops working when removed; the same profile can be used on this device.
 */
test('home profile with a read-only link for a screen', async ({ page, browser }) => {
  await login(page);
  await page.goto('/impostazioni/home');
  const name = `Schermo ${String(Date.now())}`;
  await page.getByRole('button', { name: 'Nuovo profilo' }).click();
  await page.getByLabel('Nome del profilo').fill(name);
  await page.getByRole('button', { name: 'Crea', exact: true }).click();
  await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Crea il link' }).click();
  const url = await page.getByLabel(/Copialo adesso/).inputValue();
  await expect(page.getByRole('checkbox', { name: 'Spese del mese' })).not.toBeChecked();

  // Another browser, never logged in.
  const visitor = await browser.newContext({ locale: 'it-IT' });
  const wall = await visitor.newPage();
  await wall.goto(url);
  await expect(wall.getByRole('heading', { level: 1 })).toHaveText(/^\d\d:\d\d$/);
  await expect(wall.getByRole('region', { name: 'Meteo' })).toContainText('7°');
  await expect(wall.getByRole('heading', { name: 'Impegni' })).toBeVisible();
  await expect(wall.getByText('Spese')).toHaveCount(0);
  // Nothing covers it: the start-up screen has left.
  await expect(wall.locator('#qg-splash')).toHaveCount(0);
  // It opens nothing else.
  await wall.goto('/');
  await expect(wall).toHaveURL(/\/login/);

  // On this device the profile changes the Home.
  await page.getByRole('checkbox', { name: 'Cattura rapida' }).click();
  await expect(page.getByRole('checkbox', { name: 'Cattura rapida' })).not.toBeChecked();
  await page.getByRole('button', { name: 'Usa su questo dispositivo' }).click();
  await page.goto('/');
  await expect(page.getByRole('link', { name: /^Meteo: / })).toBeVisible();
  await expect(page.getByRole('textbox', { name: /Scrivi un appunto/ })).toHaveCount(0);

  // Deleted: the link dies and the device goes back to the main layout.
  await page.goto('/impostazioni/home');
  await page.getByRole('button', { name: `Elimina «${name}»` }).click();
  await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  // Taken back once, then for good: it is deleted when the bar goes away.
  const undo = page.locator('.qg-undo');
  await undo.getByRole('button', { name: 'Annulla' }).click();
  await page.getByRole('button', { name, exact: true }).click();
  await page.getByRole('button', { name: `Elimina «${name}»` }).click();
  await expect(undo).toBeVisible();
  await expect(undo).toHaveCount(0, { timeout: 10_000 });
  await wall.goto(url);
  await expect(wall.getByText(/Questo link non è valido/)).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: /Scrivi un appunto/ })).toBeVisible();
  await visitor.close();
});
