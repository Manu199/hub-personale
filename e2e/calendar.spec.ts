import { expect, login, test } from './fixtures';

/** Next Monday (or today if it is Monday) as YYYY-MM-DD, in Italian time. */
function nextMonday(): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date());
  const [year = 1970, month = 1, day = 1] = today.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const shift = (8 - date.getUTCDay()) % 7;
  date.setUTCDate(date.getUTCDate() + shift);
  return date.toISOString().slice(0, 10);
}

/**
 * Phase 3 acceptance: a Monday-Friday recurring event shows up in every view, and the private
 * .ics feed publishes it for a phone calendar. (Reminder delivery is covered by the API tests
 * with a fake push service: a real one cannot be reached from the test browser.)
 */
test('calendar: weekday series in all views and in the .ics feed', async ({ page }) => {
  test.setTimeout(90_000);
  await login(page);
  const monday = nextMonday();

  await page.goto(`/calendario?data=${monday}`);
  await page.getByRole('button', { name: 'Nuovo' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nuovo evento' });
  await dialog.getByLabel('Titolo').fill('Lezione serale');
  await dialog.getByLabel('Inizio', { exact: true }).fill(monday);
  await dialog.getByLabel('Ora di inizio').fill('18:00');
  await dialog.getByLabel('Fine', { exact: true }).fill(monday);
  await dialog.getByLabel('Ora di fine').fill('22:00');
  await dialog.getByRole('combobox', { name: 'Ripeti' }).click();
  await page.getByRole('option', { name: 'Giorni feriali (lun-ven)' }).click();
  await expect(dialog.getByText('Ogni giorno feriale (lun-ven)')).toBeVisible();
  await dialog.getByLabel('Luogo (facoltativo)').fill('Aula 3');
  await dialog.getByRole('button', { name: 'Salva' }).click();
  await expect(page.getByText('Evento creato.')).toBeVisible();

  const showView = async (label: string) => {
    await page
      .getByRole('group', { name: 'Vista' })
      .getByRole('button', { name: label, exact: true })
      .click();
  };
  const lessons = page.locator('.qg-calendar').getByText('Lezione serale');

  await showView('Settimana');
  await expect(lessons).toHaveCount(5);
  await showView('Agenda');
  await expect(lessons).toHaveCount(5);
  await showView('Giorno');
  await expect(lessons).toHaveCount(1);
  await showView('Mese');
  await expect(lessons.first()).toBeVisible();
  await expect.poll(() => lessons.count()).toBeGreaterThanOrEqual(5);

  // --- Private feed -------------------------------------------------------------------------
  await page.goto('/impostazioni/calendario');
  await page.getByRole('button', { name: 'Nuovo feed' }).click();
  await page.getByRole('button', { name: 'Crea' }).click();
  const address = page.getByRole('textbox', { name: 'Indirizzo del feed' });
  await expect(address).toHaveValue(/\/ics\/[A-Za-z0-9_-]{43}\.ics$/);
  const url = await address.inputValue();
  await page.getByRole('button', { name: 'Fatto' }).click();

  // A phone calendar fetches it with no cookie at all.
  const response = await page.request.fetch(url, { headers: { cookie: '' } });
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toBe('text/calendar; charset=utf-8');
  const body = (await response.text()).replace(/\r\n /g, '');
  expect(body).toContain('BEGIN:VCALENDAR');
  expect(body).toContain('SUMMARY:Lezione serale');
  expect(body).toContain(`DTSTART;TZID=Europe/Rome:${monday.replaceAll('-', '')}T180000`);
  expect(body).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR');
  expect(body).toContain('LOCATION:Aula 3');

  // Revoked: the address stops working.
  await page.getByRole('button', { name: 'Revoca Telefono' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Revoca' }).click();
  await expect(page.getByText('Nessun feed attivo.')).toBeVisible();
  expect((await page.request.fetch(url)).status()).toBe(404);
});

test('to-do: add, complete and find it among the completed ones', async ({ page }) => {
  await login(page);
  await page.goto('/attivita');
  await page.getByLabel('Nuova attività').fill('Comprare il toner');
  await page.getByLabel('Nuova attività').press('Enter');
  const checkbox = page.getByRole('checkbox', { name: 'Completata: Comprare il toner' });
  await expect(checkbox).toBeVisible();
  await checkbox.click();
  await expect(page.getByText('Completata: Comprare il toner')).toBeVisible();
  await page.getByRole('tab', { name: 'Completate' }).click();
  await expect(page.getByRole('button', { name: 'Comprare il toner', exact: true })).toBeVisible();
});
