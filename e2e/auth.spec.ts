import { expect, login, test, TEST_PASSWORD } from './fixtures';

test('nothing is reachable without logging in', async ({ page, request }) => {
  await page.goto('/impostazioni/sistema');
  await expect(page).toHaveURL(/\/login\?next=%2Fimpostazioni%2Fsistema$/);
  await expect(page.getByRole('heading', { name: 'Accedi' })).toBeVisible();

  for (const url of ['/api/system/status', '/api/auth/sessions', '/api/auth/login-log']) {
    const res = await request.get(url);
    expect(res.status(), url).toBe(401);
  }
});

test('logs in, survives a reload, and logs out', async ({ page }) => {
  await page.goto('/impostazioni/dispositivi');
  await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Accedi' }).click();
  // Back to the page that was asked for before the login.
  await expect(page).toHaveURL(/\/impostazioni\/dispositivi$/);
  await expect(page.getByText('Questo dispositivo')).toBeVisible();

  await page.reload();
  await expect(page.getByText('Questo dispositivo')).toBeVisible();

  // The device list has an "Esci" button for this device (works on every screen size).
  await page.getByRole('button', { name: /\(questo dispositivo\)/ }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/login/);
});

test('the session cookie is httpOnly, SameSite=Strict, and only persistent with "Ricordami"', async ({
  page,
  context,
}) => {
  // Check the Set-Cookie header the server sends: WebKit on Windows misreports SameSite in
  // context.cookies(), so the header is the reliable source.
  const loginResponse = page.waitForResponse('**/api/auth/login');
  await login(page);
  const setCookies = (await (await loginResponse).headerValue('set-cookie')) ?? '';
  // The header also clears the (unused) 2FA challenge cookie: look at the session one only.
  const sessionCookie = setCookies.split('\n').find((line) => line.startsWith('qg_session=')) ?? '';
  expect(sessionCookie).toMatch(/^qg_session=[\w-]{43};/);
  expect(sessionCookie).toContain('HttpOnly');
  expect(sessionCookie).toContain('SameSite=Strict');
  expect(sessionCookie).not.toContain('Max-Age');

  let cookie = (await context.cookies()).find((c) => c.name === 'qg_session');
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.expires).toBe(-1); // browser-session cookie

  await context.clearCookies();
  await login(page, { remember: true });
  cookie = (await context.cookies()).find((c) => c.name === 'qg_session');
  const days = ((cookie?.expires ?? 0) * 1000 - Date.now()) / 86_400_000;
  expect(days).toBeGreaterThan(29);
  expect(days).toBeLessThanOrEqual(30);
});

test('5 wrong passwords lock the login, with a countdown', async ({ page }) => {
  await page.goto('/login');
  const password = page.getByLabel('Password', { exact: true });
  const submit = page.getByRole('button', { name: 'Accedi' });

  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await password.fill(`password-sbagliata-${String(attempt)}`);
    await submit.click();
    const left = 5 - attempt;
    await expect(page.getByRole('alert')).toContainText(
      left === 1 ? 'Resta 1 tentativo' : `Restano ${String(left)} tentativi`,
    );
  }
  await password.fill('password-sbagliata-5');
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('accesso bloccato per 15 minuti');
  await expect(page.getByRole('alert')).toContainText(/Riprova tra 1[45]:\d\d/);
  await expect(submit).toBeDisabled();

  // Even the right password is refused while locked.
  await page.reload();
  await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Accedi' }).click();
  await expect(page.getByRole('alert')).toContainText('accesso bloccato');
});

test('every attempt appears in the login log', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Password', { exact: true }).fill('password-sbagliata');
  await page.getByRole('button', { name: 'Accedi' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await login(page);

  await page.goto('/impostazioni/accessi');
  await expect(page.getByText('Password errata').first()).toBeVisible();
  await expect(page.getByText('Accesso riuscito').first()).toBeVisible();
});

test('the start-up splash leaves after the login and after a reload', async ({ page }) => {
  await page.goto('/');
  const splash = page.locator('#qg-splash');
  // On the login page the splash leaves as soon as the session is known.
  await expect(page.getByRole('heading', { name: 'Accedi' })).toBeVisible();
  await expect(splash).toHaveCount(0);
  await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Accedi' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Meteo' }).first()).toBeVisible();

  await page.reload();
  await expect(splash).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Meteo' }).first()).toBeVisible();
});
