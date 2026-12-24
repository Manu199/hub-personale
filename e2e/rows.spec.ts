import { expect, login, test } from './fixtures';

test('the whole row opens it, and only one window at a time is open', async ({ page }) => {
  await login(page);
  const create = async (path: string, data: object) => {
    const response = await page.request.post(`/api/${path}`, {
      data,
      headers: { 'x-qg-request': '1' },
    });
    expect(response.ok(), path).toBe(true);
  };
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
  const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
  await create('tasks', {
    title: 'Riga da toccare',
    notes: '',
    dueDate: null,
    dueAt: null,
    priority: 0,
    project: null,
    reminders: [],
    parentUid: null,
  });
  const answer = await page.request.get('/api/calendar/calendars');
  const { calendars } = (await answer.json()) as { calendars: { id: number }[] };
  await create('calendar/events', {
    calendarId: calendars[0]?.id,
    title: 'Evento da aprire',
    description: '',
    location: '',
    allDay: true,
    start: today,
    end: tomorrow,
    rrule: 'FREQ=DAILY;COUNT=5',
    reminders: [],
  });

  // The empty right side of the row, far from the title; the checkbox keeps its own job.
  await page.goto('/attivita');
  const title = page.getByRole('button', { name: 'Riga da toccare', exact: true });
  const row = page.locator('.qg-row', { has: title });
  const box = await row.boundingBox();
  if (!box) throw new Error('The row is not on screen');
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height / 2);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Cosa c’è da fare')).toHaveValue('Riga da toccare');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Completata: Riga da toccare' }).click();
  await expect(title).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
  // Ticked by mistake: it comes back.
  await page.locator('.qg-undo').getByRole('button', { name: 'Annulla' }).click();
  await expect(title).toBeVisible();

  // An appointment of the Home opens itself, and deleting it asks in the same window.
  await page.goto('/');
  await page.getByRole('link', { name: 'Evento da aprire', exact: true }).first().click();
  await expect(dialog.getByLabel('Titolo')).toHaveValue('Evento da aprire');
  await expect(page).toHaveURL(/\/calendario$/);
  await dialog.getByRole('button', { name: 'Elimina' }).click();
  await expect(dialog.getByText('Quali occorrenze vuoi eliminare?')).toBeVisible();
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Annulla' }).click();
  await expect(dialog.getByLabel('Titolo')).toHaveValue('Evento da aprire');
  await dialog.getByRole('button', { name: 'Elimina' }).click();
  await dialog.getByLabel('Tutti gli eventi della serie').check();
  await dialog.getByRole('button', { name: 'Elimina' }).click();
  await expect(dialog).toHaveCount(0);
});
