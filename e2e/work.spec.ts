import { expect, goToSection, login, test } from './fixtures';

/**
 * Phase 10 acceptance: the Work page reads the current month from the (fake) «Work hours» Apps
 * Script, which has 6:00–14:00 on the first three days of the month.
 */
test('shows the hours of this month from the sheet', async ({ page }) => {
  await login(page);
  await goToSection(page, 'Lavoro');
  await expect(page.getByRole('heading', { name: 'Lavoro', level: 1 })).toBeVisible();

  await expect(page.getByText('24:00 h', { exact: true })).toBeVisible();
  await expect(page.getByText('3 giorni lavorati')).toBeVisible();
  const table = page.getByRole('table', { name: 'Giorni lavorati' });
  await expect(table.getByRole('row')).toHaveCount(4);
  await expect(table.getByRole('row').nth(1)).toContainText('6:00–14:00');

  // Refreshing asks the sheet again and keeps the same numbers.
  await page.getByRole('button', { name: 'Aggiorna' }).click();
  await expect(page.getByText('24:00 h', { exact: true })).toBeVisible();
});
