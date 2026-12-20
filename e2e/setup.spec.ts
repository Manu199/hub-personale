import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { TEST_SECRET_KEY } from '../apps/api/test/fixtures';
import { expect, test } from './fixtures';

/**
 * A new installation: its own server with an empty database and no password. The account is
 * created in the browser with the code the server prints, as whoever clones the repository does.
 */
test('creates the account on the first start', async ({ page }, testInfo) => {
  const port = testInfo.project.name === 'desktop-chrome' ? 4193 : 4194;
  const origin = `http://localhost:${String(port)}`;
  const dataDir = path.resolve('.e2e-data', `setup-${testInfo.project.name}`);
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.mkdirSync(dataDir, { recursive: true });
  const server = spawn(process.execPath, ['apps/api/dist/main.js'], {
    env: {
      PATH: process.env.PATH,
      SYSTEMROOT: process.env.SYSTEMROOT,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      LOG_LEVEL: 'warn',
      DATA_DIR: dataDir,
      WEB_DIST_DIR: 'apps/web/dist',
      PUBLIC_URL: origin,
      TRUST_PROXY: '127.0.0.1',
      QG_PASSWORD_HASH: '',
      QG_SECRET_KEY: TEST_SECRET_KEY,
      // Nothing listens there: this test never asks for the real weather.
      OPEN_METEO_URL: 'http://127.0.0.1:9',
    },
  });
  try {
    let output = '';
    server.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    const printed = /Codice di configurazione: (\S+)/;
    await expect.poll(() => output, { timeout: 20_000 }).toMatch(printed);
    const code = printed.exec(output)?.[1] ?? '';

    await page.goto(origin);
    await expect(page.getByText('Crea il tuo account')).toBeVisible();
    await page.getByLabel('Il tuo nome').fill('Prova');
    await page.getByLabel('Password', { exact: true }).fill('una frase lunga per la prova');
    await page.getByLabel('Ripeti la password').fill('una frase diversa');
    await page.getByLabel('Codice di configurazione').fill(code);
    const create = page.getByRole('button', { name: "Crea l'account" });
    await create.click();
    await expect(page.getByText('Le due password non coincidono.')).toBeVisible();
    await page.getByLabel('Ripeti la password').fill('una frase lunga per la prova');
    await create.click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Prova');
  } finally {
    server.kill();
  }
});
