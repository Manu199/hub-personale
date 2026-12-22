import type { Locator, Page } from '@playwright/test';
import { expect, login, test } from './fixtures';

/** Holds `row` for a moment, then carries it over `target`. */
async function dragOnto(page: Page, row: Locator, target: Locator) {
  // Let the page and the rows finish coming in: the boxes must be still.
  await page.waitForTimeout(800);
  const from = await row.boundingBox();
  const to = await target.boundingBox();
  if (!from || !to) throw new Error('row not visible');
  const x = from.x + from.width / 2;
  const start = from.y + from.height / 2;
  const end = to.y + to.height / 2;
  await page.mouse.move(x, start);
  await page.mouse.down();
  await page.waitForTimeout(450);
  for (let step = 1; step <= 10; step += 1) {
    await page.mouse.move(x, start + ((end - start) * step) / 10);
    await page.waitForTimeout(20);
  }
  await page.waitForTimeout(150);
  await page.mouse.up();
}

test('tasks are put in order with a hold and a drag', async ({ page }) => {
  await login(page);
  await page.goto('/attivita');
  const mark = `ordine-${String(Date.now())}`;
  for (const name of ['uno', 'due', 'tre']) {
    await page.getByLabel('Nuova attività').fill(`${mark} ${name}`);
    await page.getByLabel('Nuova attività').press('Enter');
    await expect(page.getByRole('button', { name: `${mark} ${name}`, exact: true })).toBeVisible();
  }
  const rows = page.getByRole('listitem').filter({ hasText: mark });
  const names = () => rows.allInnerTexts().then((all) => all.map((text) => text.trim()));
  const order = (...list: string[]) => list.map((name) => `${mark} ${name}`);
  await expect.poll(names).toEqual(order('uno', 'due', 'tre'));

  await dragOnto(page, rows.nth(2), rows.nth(0));
  await expect.poll(names).toEqual(order('tre', 'uno', 'due'));
  // The drop opens nothing, and the order was saved.
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.reload();
  await expect.poll(names).toEqual(order('tre', 'uno', 'due'));

  // Without a drag, from the menu of the row.
  await page.getByRole('button', { name: `Azioni per ${mark} tre` }).click();
  await page.getByRole('menuitem', { name: 'Sposta giù' }).click();
  await expect.poll(names).toEqual(order('uno', 'tre', 'due'));
});

test('the boxes of the Home are dragged in the settings', async ({ page }) => {
  await login(page);
  await page.goto('/impostazioni/home');
  const rows = page.getByRole('list', { name: 'Riquadri della Home' }).getByRole('listitem');
  const first = (await rows.nth(0).innerText()).trim();
  const second = (await rows.nth(1).innerText()).trim();
  // Away from the phone's bottom bar.
  await rows.nth(0).evaluate((row) => row.scrollIntoView({ block: 'center' }));
  await dragOnto(page, rows.nth(0), rows.nth(1));
  await expect(rows.nth(0)).toHaveText(second);
  await expect(rows.nth(1)).toHaveText(first);
  // Right after a drop the click is swallowed on purpose (it would open links).
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: `Sposta su «${first}»` }).click();
  await expect(rows.nth(0)).toHaveText(first);
});
