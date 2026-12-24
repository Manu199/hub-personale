import { expect, goToSection, login, test } from './fixtures';
import { samplePdf } from './sample-pdf';

/**
 * «Libri»: a PDF uploaded from the page is read inside QG, opens again where it was left and
 * keeps the bookmarks; «Curiosità» shows the chosen languages; «Meteo» takes more cities.
 */
test('books: upload a PDF, turn its pages, find the same page again', async ({ page }) => {
  await login(page);
  await goToSection(page, 'Libri');
  await page.getByLabel('Scegli i libri da caricare').setInputFiles({
    name: 'Viaggio_di_prova.pdf',
    mimeType: 'application/pdf',
    buffer: samplePdf(12),
  });
  const tile = page.getByRole('link', { name: /Viaggio di prova/ });
  await expect(tile).toContainText('Da iniziare');
  // Its first page becomes the cover, with the title still written below.
  await expect(tile.locator('img')).toHaveAttribute('src', /^data:image\/jpeg/);
  await expect(tile).toContainText('Viaggio di prova');
  await tile.click();

  await expect(page.getByText('Pagina 1 di 12')).toBeVisible();
  const firstSheet = page.getByRole('img', { name: 'Pagina 1', exact: true });
  await expect(firstSheet.locator('canvas')).toBeVisible();

  // On a wide screen two pages are side by side: one turn goes from the cover to pages 2 and 3.
  await page.getByRole('button', { name: 'Pagina successiva' }).click();
  await expect(page.getByText(/^Pagina 2 di 12$/)).toBeVisible();
  const slider = page.getByRole('slider', { name: 'Pagina' });
  const before = Number(await slider.inputValue());
  const sheet = page.getByRole('img', { name: /^Pagina \d+$/ }).last();
  await expect(sheet.locator('canvas')).toBeVisible();

  await page.getByRole('button', { name: 'Metti un segnalibro' }).click();
  await expect(page.getByRole('button', { name: 'Togli il segnalibro' })).toBeVisible();
  const saved = page.waitForResponse((response) => response.url().endsWith('/progress'));
  await page.getByRole('button', { name: 'Pagina successiva' }).click();
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(before);
  const reached = await slider.inputValue();
  await saved;

  // Closed and opened again: the same page.
  await page.reload();
  await expect(slider).toHaveValue(reached);
  await page.getByRole('button', { name: 'I tuoi segnalibri' }).click();
  await page.getByRole('button', { name: 'Pag. 2' }).click();
  await expect(slider).toHaveValue('2');

  await page.getByRole('button', { name: 'Ingrandisci la pagina' }).click();
  await expect(
    page.getByRole('img', { name: 'Pagina 2', exact: true }).locator('canvas'),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Torna ai libri' }).click();
  await expect(tile).toContainText(/Pagina \d+ di 12/);

  // A started book is one tap away from the Home.
  await page.goto('/');
  const resume = page.getByRole('link', { name: /Riprendi a leggere.*Viaggio di prova/ });
  await resume.click();
  await expect(page.getByText(/^Pagina 2 di 12$/)).toBeVisible();

  // Taken off the Home, it stays away until the book is opened again.
  await page.goto('/');
  await page.getByRole('button', { name: 'Togli il libro dalla Home' }).click();
  await expect(resume).toBeHidden();
  const asked = page.waitForResponse((response) => response.url().endsWith('/books/current'));
  await page.reload();
  await asked;
  await expect(resume).toBeHidden();
  await goToSection(page, 'Libri');
  const reopened = page.waitForResponse((response) => response.url().endsWith('/progress'));
  await tile.click();
  await reopened;
  await page.goto('/');
  await expect(resume).toBeVisible();
});

test('books: enlarge with two fingers, move with one, scroll the plain PDF', async ({
  page,
  browserName,
}) => {
  await login(page);
  await goToSection(page, 'Libri');
  await page.getByLabel('Scegli i libri da caricare').setInputFiles({
    name: 'Zoom_di_prova.pdf',
    mimeType: 'application/pdf',
    buffer: samplePdf(12),
  });
  await page.getByRole('link', { name: /Zoom di prova/ }).click();
  const sheet = (number: number) =>
    page.getByRole('img', { name: `Pagina ${String(number)}`, exact: true });
  const boxOf = async (number: number) => {
    const box = await sheet(number).boundingBox();
    if (!box) throw new Error(`Page ${String(number)} is not on screen`);
    return box;
  };
  const slider = page.getByRole('slider', { name: 'Pagina' });
  await expect(sheet(1).locator('canvas')).toBeVisible();
  const whole = await boxOf(1);

  // The button enlarges and goes back; an enlarged page stays so on the next one.
  await page.getByRole('button', { name: 'Ingrandisci la pagina' }).click();
  await expect.poll(async () => (await boxOf(1)).width / whole.width).toBeCloseTo(2, 1);
  await page.getByRole('button', { name: 'Pagina successiva' }).click();
  await expect(slider).toHaveValue('2');
  await expect.poll(async () => (await boxOf(2)).width / whole.width).toBeCloseTo(2, 1);
  await page.getByRole('button', { name: 'Torna alla pagina intera' }).click();
  await expect.poll(async () => (await boxOf(2)).width / whole.width).toBeCloseTo(1, 1);

  // Two fingers: only Chromium can be given real touches.
  if (browserName === 'chromium') {
    const touch = await page.context().newCDPSession(page);
    const send = (type: string, ...points: [number, number][]) =>
      touch.send('Input.dispatchTouchEvent', {
        type: type as 'touchStart',
        touchPoints: points.map(([x, y], id) => ({ x, y, id })),
      });
    const before = await boxOf(2);
    const [x, y] = [before.x + before.width / 2, before.y + before.height / 2];
    await send('touchStart', [x - 40, y]);
    await send('touchStart', [x - 40, y], [x + 40, y]);
    for (let step = 1; step <= 6; step += 1) {
      await send(
        'touchMove',
        [x - 40 - step * 10, y + step * 5],
        [x + 40 + step * 10, y + step * 5],
      );
    }
    await send('touchEnd');
    await expect.poll(async () => (await boxOf(2)).width / before.width).toBeCloseTo(2.5, 1);
    // The middle of the page followed the middle of the fingers.
    const large = await boxOf(2);
    expect(Math.abs(large.x + large.width / 2 - x)).toBeLessThan(3);
    expect(Math.abs(large.y + large.height / 2 - y - 30)).toBeLessThan(3);

    await send('touchStart', [x, y]);
    for (let step = 1; step <= 5; step += 1) await send('touchMove', [x - step * 12, y]);
    await send('touchEnd');
    await expect.poll(async () => large.x - (await boxOf(2)).x).toBeGreaterThan(40);
    // Moving an enlarged page does not turn it.
    await expect(slider).toHaveValue('2');
    await page.getByRole('button', { name: 'Torna alla pagina intera' }).click();
    await expect.poll(async () => (await boxOf(2)).width / whole.width).toBeCloseTo(1, 1);
  }

  // The plain PDF: pages one under the other, kept for the next time.
  await page.getByRole('button', { name: 'Passa al PDF semplice' }).click();
  await expect(sheet(2).locator('canvas')).toBeVisible();
  await expect(sheet(3)).toBeAttached();
  const [second, third] = [await boxOf(2), await boxOf(3)];
  expect(third.y).toBeGreaterThan(second.y + second.height);
  await page.getByRole('button', { name: 'Pagina successiva' }).click();
  await expect(slider).toHaveValue('3');
  if (browserName === 'chromium') {
    await page.mouse.move(second.x + 50, second.y + 100);
    await page.mouse.wheel(0, second.height * 2);
    await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(3);
  }
  await page.reload();
  await expect(page.getByRole('button', { name: 'Passa al libro da sfogliare' })).toBeVisible();
  await page.getByRole('button', { name: 'Passa al libro da sfogliare' }).click();
  await expect(page.getByRole('button', { name: 'Passa al PDF semplice' })).toBeVisible();
});

test('bottom bar: choose its sections on the phone', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the bar is only on phones');
  await login(page);
  await page.getByRole('button', { name: 'Altro' }).click();
  await page.getByRole('link', { name: 'Personalizza la barra' }).click();
  await page.getByRole('checkbox', { name: 'Attività' }).click();
  await page.getByRole('checkbox', { name: 'Libri', exact: true }).click();
  await page.reload();
  const bar = page
    .getByRole('navigation', { name: 'Sezioni', exact: true })
    .locator('visible=true');
  await expect(bar.getByRole('link')).toHaveText(['Oggi', 'Diario', 'Calendario', 'Libri']);
  await bar.getByRole('link', { name: 'Libri', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Libri', level: 1 })).toBeVisible();
});

test('curiosities: choose the languages and look at yesterday', async ({ page }) => {
  await login(page);
  await goToSection(page, 'Curiosità');
  const words = page.getByRole('region', { name: 'Parole del giorno' });
  await expect(words.getByRole('listitem')).toHaveCount(4);
  await page.getByRole('button', { name: 'Scegli' }).click();
  await page.getByRole('checkbox', { name: 'Spagnolo' }).click();
  await page.getByRole('button', { name: 'Salva' }).click();
  await expect(words.getByRole('listitem')).toHaveCount(3);
  await page.getByRole('button', { name: 'Giorno prima' }).click();
  await expect(page.getByRole('button', { name: 'Giorno dopo' })).toBeEnabled();
});

test('curiosities: choose what the Home box shows', async ({ page }) => {
  await login(page);
  const words = page.getByRole('list', { name: 'Parole del giorno' });
  await expect(words.getByRole('listitem')).toHaveCount(4);
  await page.getByRole('button', { name: 'Scegli cosa mostrare nelle curiosità' }).click();
  const dialog = page.getByRole('dialog', { name: 'Che cosa mostrare nella Home' });
  // A long press inside the dialog must not pick the card up.
  await dialog.getByText('Spagnolo').click({ delay: 500 });
  await dialog.getByRole('checkbox', { name: 'Curiosità del giorno' }).click();
  await dialog.getByRole('button', { name: 'Salva' }).click();
  await expect(dialog).toBeHidden();
  await expect(words.getByRole('listitem')).toHaveCount(3);
  await page.reload();
  await expect(words.getByRole('listitem')).toHaveCount(3);
  await expect(words.getByText('Spagnolo')).toBeHidden();
  // As it was, for the next run.
  await page.getByRole('button', { name: 'Scegli cosa mostrare nelle curiosità' }).click();
  await dialog.getByText('Spagnolo').click();
  await dialog.getByRole('checkbox', { name: 'Curiosità del giorno' }).click();
  await dialog.getByRole('button', { name: 'Salva' }).click();
  await expect(words.getByRole('listitem')).toHaveCount(4);
});

test('weather: add a city and show it on the Home', async ({ page }) => {
  await login(page);
  await goToSection(page, 'Meteo');
  await page.getByRole('button', { name: 'Gestisci' }).click();
  await page.getByLabel('Cerca una città').fill('torino');
  await page.getByRole('button', { name: /Torino.*Piemonte/ }).click();
  await page.getByRole('checkbox', { name: 'Mostra Torino nella Home' }).click();
  await expect(page.getByRole('checkbox', { name: 'Mostra Torino nella Home' })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Torino' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.goto('/');
  const others = page.getByRole('list', { name: 'Altre città' });
  await expect(others.getByRole('link', { name: /Torino/ })).toBeVisible();
});

test('home: asks for the name and greets with it', async ({ page }) => {
  await login(page);
  // The name is saved on the server: the first device to run this test is the one asked.
  const ask = page.getByRole('textbox', { name: 'Il tuo nome' });
  await expect(page.getByRole('heading', { name: 'Cattura rapida' }).first()).toBeVisible();
  if (await ask.isVisible()) {
    await ask.fill('Ada');
    await page.getByRole('button', { name: 'Conferma' }).click();
  } else {
    await page.goto('/impostazioni/home');
    await ask.fill('Ada');
    const confirm = page.getByRole('button', { name: 'Conferma' });
    if (await confirm.isEnabled()) await confirm.click();
    await page.goto('/');
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Buon.* Ada,$/);
});

test('books: a link that is not on the public web is refused, and can be corrected', async ({
  page,
}) => {
  await login(page);
  await goToSection(page, 'Libri');
  await page.getByRole('button', { name: 'Da un link' }).click();
  const dialog = page.getByRole('dialog', { name: 'Aggiungi da un link' });
  const add = dialog.getByRole('button', { name: 'Aggiungi ai libri' });
  await expect(add).toBeDisabled();
  await dialog.getByLabel('Link al PDF').fill('http://127.0.0.1/libro.pdf');
  await add.click();
  await expect(dialog.getByText('Si possono usare solo link di siti pubblici.')).toBeVisible();
  await expect(add).toBeEnabled();
});
