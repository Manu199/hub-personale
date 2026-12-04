import { expect, goToSection, login, test } from './fixtures';

/**
 * Phase 7 acceptance: an expense from the quick capture lands in "Spese", a personal token
 * captures from outside the browser, and Ctrl+K finds what was written. Bookmark previews and
 * homelab checks need the network: they are covered by the API tests with fakes.
 */
test('expenses, capture token and global search', async ({ page }) => {
  test.setTimeout(90_000);
  await login(page);

  // An expense from the Home.
  const capture = page.getByRole('textbox', { name: /Scrivi un appunto/ });
  await capture.fill('s: 12,50 cibo pizza e2e');
  await expect(page.getByText(/Spesa di 12,50\s€ in «Cibo»/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect(page.getByText(/Spesa di 12,50\s€ in «Cibo», oggi\./)).toBeVisible();
  await expect(capture).toHaveValue('');

  await goToSection(page, 'Spese');
  await expect(page.getByText('pizza e2e')).toBeVisible();
  await expect(page.getByText(/12,50\s€/).first()).toBeVisible();

  // A personal token, shown once, captures without the session.
  await page.goto('/impostazioni/cattura');
  await page.getByLabel('Nome').fill('Script e2e');
  await page.getByRole('button', { name: 'Crea token' }).click();
  const secret = await page.getByRole('textbox', { name: 'Token' }).inputValue();
  expect(secret).toMatch(/^qgc_/);
  await page.getByRole('button', { name: 'Fatto' }).click();
  await expect(page.getByText('Script e2e')).toBeVisible();

  const anonymous = await page.request.post('/api/capture', {
    data: { text: 'Nota dal comando rapido e2e' },
    headers: { Authorization: 'Bearer qgc_non_valido' },
  });
  expect(anonymous.status()).toBe(401);
  const captured = await page.request.post('/api/capture', {
    data: { text: 'Nota dal comando rapido e2e' },
    headers: { Authorization: `Bearer ${secret}` },
  });
  expect(captured.status()).toBe(201);

  // Ctrl+K finds the note written through the token and opens it.
  await page.keyboard.press('Control+k');
  const search = page.getByRole('combobox', { name: 'Cerca o vai a una pagina' });
  await search.fill('comando rapido');
  const result = page.getByRole('option', { name: /Nota dal comando rapido e2e/ });
  await expect(result).toBeVisible();
  await result.click();
  await expect(page).toHaveURL(/\/diario\//);
  await expect(page.getByText('Nota dal comando rapido e2e').first()).toBeVisible();
});
