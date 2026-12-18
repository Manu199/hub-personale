// Serves the production build locally exactly as the container does (Fastify + built SPA),
// with a throw-away database and the TEST password (apps/api/test/test-credentials.json),
// never your real one, and the in-memory Nextcloud of the tests for the Drive (port 4185).
// Run `pnpm build` first.
//
//   pnpm preview            → http://localhost:4173
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const port = process.env.PORT ?? '4173';
const credentials = JSON.parse(fs.readFileSync('apps/api/test/test-credentials.json', 'utf8'));
const dataDir = path.resolve('.preview-data');
fs.mkdirSync(dataDir, { recursive: true });

// School register: the sample agenda of the tests, copied once so it can be edited (or replaced
// with apps/api/test/fixtures/sogi/agenda-aggiornata.json) and synced again from the calendar.
const schoolFile = path.join(dataDir, 'sogi-agenda.json');
if (!fs.existsSync(schoolFile)) {
  fs.copyFileSync('apps/api/test/fixtures/sogi/agenda.json', schoolFile);
}

if (!fs.existsSync('apps/api/dist/main.js') || !fs.existsSync('apps/web/dist/index.html')) {
  console.error('Build mancante: esegui prima `pnpm build`.');
  process.exit(1);
}

const nextcloudPort = '4185';
const nextcloud = spawn('pnpm', ['exec', 'tsx', 'e2e/fake-nextcloud-server.ts', nextcloudPort], {
  stdio: 'inherit',
  shell: true,
});

const child = spawn(process.execPath, ['apps/api/dist/main.js'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: port,
    PUBLIC_URL: `http://localhost:${port}`,
    DATA_DIR: dataDir,
    WEB_DIST_DIR: path.resolve('apps/web/dist'),
    QG_PASSWORD_HASH: credentials.passwordHash,
    QG_SECRET_KEY: credentials.secretKey,
    NEXTCLOUD_URL: `http://127.0.0.1:${nextcloudPort}`,
    NEXTCLOUD_USER: 'qg',
    NEXTCLOUD_APP_PASSWORD: 'app-password-test',
    OPEN_METEO_URL: `http://127.0.0.1:${nextcloudPort}`,
    NAVIDROME_URL: `http://127.0.0.1:${nextcloudPort}`,
    NAVIDROME_USER: 'qg',
    NAVIDROME_PASSWORD: 'navidrome-password-test',
    // The fake «Work hours» Apps Script (apps/api/test/fake-work-hours.ts), current year.
    WORK_HOURS_URL: `http://127.0.0.1:${nextcloudPort}/macros/s/qg/exec`,
    WORK_HOURS_SECRET: 'r'.repeat(40),
    WORK_HOURS_DOCUMENTS: `${new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' }).slice(0, 4)}=documento-2026-abcdef`,
    // The fake Wallet REST API (apps/api/test/fake-wallet.ts).
    WALLET_API_URL: `http://127.0.0.1:${nextcloudPort}/wallet`,
    WALLET_API_TOKEN: 'wallet-test-token-0123456789',
    SOGI_SOURCE: 'file',
    SOGI_FILE: schoolFile,
  },
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    child.kill(signal);
    nextcloud.kill(signal);
  });
}
child.on('exit', (code) => {
  nextcloud.kill();
  process.exit(code ?? 0);
});
