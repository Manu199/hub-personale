import fs from 'node:fs';
import path from 'node:path';
import { expect, login, test } from './fixtures';

const FIXTURES = path.resolve('apps/api/test/fixtures/sogi');

/**
 * An agenda with only a September event: syncing it marks every December event as gone, so
 * the tests that follow see an empty register (an empty list would be ignored on purpose).
 */
const NOTHING_IN_DECEMBER = [{ start: '2026-09-14', title: 'Inizio delle lezioni' }];

/**
 * School register in the calendar: each server reads its agenda from a JSON file
 * (SOGI_SOURCE=file, see playwright.config.ts); no request ever goes to the real register. The
 * test loads the sample agenda, then a newer one: a changed event moves, a new one appears and
 * the one gone from the register disappears.
 */
test('school register events in the calendar', async ({ page }, testInfo) => {
  const agenda = path.resolve('.e2e-data', testInfo.project.name, 'sogi-agenda.json');
  const useAgenda = (name: string) => {
    fs.copyFileSync(path.join(FIXTURES, name), agenda);
  };
  const syncNow = page.getByRole('button', { name: 'Sincronizza adesso' });
  useAgenda('agenda.json');
  try {
    await login(page);
    await page.goto('/calendario?data=2026-12-15');
    await page.getByRole('combobox', { name: 'Vista' }).click();
    await page.getByRole('option', { name: 'Agenda', exact: true }).click();
    const calendar = page.locator('.qg-calendar');

    await syncNow.click();
    await expect(
      page.getByText(/^Registro sincronizzato: .*1 evento illeggibile\.$/),
    ).toBeVisible();
    await expect(page.getByText(/Registro aggiornato adesso \(da file locale\)/)).toBeVisible();

    // Subject in front of the title; read-only details on click.
    const homework = calendar.getByText('Matematica · Compiti');
    await expect(homework).toBeVisible();
    await expect(
      calendar.getByText('Lingua e letteratura italiana · Interrogazione'),
    ).toBeVisible();
    await expect(calendar.getByText('Sistemi e reti · Verifica pratica')).toBeVisible();
    await homework.click();
    const dialog = page.getByRole('dialog', { name: 'Compiti' });
    await expect(
      dialog.getByText('Importato dal registro scolastico: si modifica lì.'),
    ).toBeVisible();
    await expect(dialog.getByText('Matematica', { exact: true })).toBeVisible();
    await expect(
      dialog.getByText('Compiti di Matematica: esercizi da pag. 112 a pag. 115'),
    ).toBeVisible();
    await expect(dialog.getByText(/15 dic 2026, 19:30–20:30/)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // The filter hides and shows them.
    const toggleRegister = async () => {
      await page.getByRole('button', { name: 'Calendari visibili' }).click();
      await page.getByRole('menuitemcheckbox', { name: 'Registro scolastico' }).click();
      await page.keyboard.press('Escape');
    };
    await toggleRegister();
    await expect(homework).toBeHidden();
    await toggleRegister();
    await expect(homework).toBeVisible();

    // A newer agenda: the homework is gone, the history test moved, a maths test appeared.
    useAgenda('agenda-aggiornata.json');
    await syncNow.click();
    await expect(
      page.getByText('Registro sincronizzato: 1 nuovo, 1 aggiornato, 1 rimosso.'),
    ).toBeVisible();
    await expect(homework).toBeHidden();
    await page.goto('/calendario?data=2026-12-22');
    await expect(calendar.getByText('Matematica · Verifica scritta')).toBeVisible();
    await page.goto('/calendario?data=2026-12-11');
    await calendar.getByText('Storia · Verifica scritta').click();
    await expect(page.getByRole('dialog').getByText(/11 dic 2026, 20:30–22:00/)).toBeVisible();
  } finally {
    fs.writeFileSync(agenda, JSON.stringify(NOTHING_IN_DECEMBER));
    await page.request.post('/api/school/sync', { headers: { 'x-qg-request': '1' } });
  }
});
