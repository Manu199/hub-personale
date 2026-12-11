import { expect, goToSection, login, test } from './fixtures';

/**
 * Privacy mode: the eye button (sidebar on desktop, header on phones) hides the work hours read
 * from the (fake) «Work hours» sheet, and the choice survives a reload.
 */
test('the eye button hides and shows sensitive values', async ({ page }) => {
  await login(page);
  await goToSection(page, 'Lavoro');
  await expect(page.getByRole('heading', { name: 'Lavoro', level: 1 })).toBeVisible();
  const total = page.getByText('24:00 h', { exact: true });
  await expect(total).toBeVisible();

  const hide = page
    .getByRole('button', { name: 'Nascondi i dati sensibili' })
    .locator('visible=true');
  await hide.click();
  await expect(total).toBeHidden();
  await expect(page.getByText('•••••').first()).toBeVisible();
  // The table keeps the days, not the hours.
  const table = page.getByRole('table', { name: 'Giorni lavorati' });
  await expect(table.getByRole('row').nth(1)).not.toContainText('8:00');

  await page.reload();
  await expect(page.getByText('3 giorni lavorati')).toBeVisible();
  await expect(total).toBeHidden();

  const show = page
    .getByRole('button', { name: 'Mostra i dati sensibili' })
    .locator('visible=true');
  await expect(show).toHaveAttribute('aria-pressed', 'true');
  await show.click();
  await expect(total).toBeVisible();
});
