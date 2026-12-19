import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { FAKE_NAVIDROME } from './apps/api/test/fake-navidrome';
import { FAKE_NEXTCLOUD } from './apps/api/test/fake-nextcloud';
import { FAKE_WORK_HOURS } from './apps/api/test/fake-work-hours';
import { FAKE_WALLET } from './apps/api/test/fake-wallet';
import { TEST_PASSWORD_HASH, TEST_SECRET_KEY } from './apps/api/test/fixtures';

/**
 * E2E tests run against the production build (`pnpm build`): the real Fastify server serving the
 * real SPA, exactly as in the container.
 *
 * Each browser project gets its own server and database, so state changed by one (2FA on,
 * lockouts) never leaks into the other. Each test also presents a different client IP through
 * X-Forwarded-For (the server trusts 127.0.0.1 as its proxy), so lockouts stay per test.
 */
const SERVERS = [
  { project: 'desktop-chrome', port: 4173, nextcloudPort: 4183, device: devices['Desktop Chrome'] },
  { project: 'mobile-safari', port: 4174, nextcloudPort: 4184, device: devices['iPhone 15'] },
] as const;

const DATA_ROOT = path.resolve('.e2e-data');
/**
 * The school register agenda each server reads (SOGI_SOURCE=file). It starts empty so other
 * tests see only their own events; e2e/school.spec.ts fills it and empties it again.
 */
const schoolFileFor = (project: string) => path.join(DATA_ROOT, project, 'sogi-agenda.json');
// Only the main process resets the databases: worker processes load this file too.
if (process.env.TEST_WORKER_INDEX === undefined) {
  fs.rmSync(DATA_ROOT, { recursive: true, force: true });
  for (const { project } of SERVERS) {
    fs.mkdirSync(path.join(DATA_ROOT, project), { recursive: true });
    fs.writeFileSync(schoolFileFor(project), '[]');
  }
}

export default defineConfig({
  testDir: 'e2e',
  // Tests share one user account per server (password, 2FA): run them one at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    // Page transitions keep the leaving page for a moment; with reduced motion it goes at once,
    // so locators never see two pages (the app's own reduced-motion path).
    reducedMotion: 'reduce',
    locale: 'it-IT',
    timezoneId: 'Europe/Rome',
    trace: 'retain-on-failure',
  },
  projects: SERVERS.map(({ project, port, device }) => ({
    name: project,
    use: { ...device, baseURL: `http://localhost:${String(port)}` },
  })),
  webServer: [
    // An in-memory Nextcloud per project (see e2e/fake-nextcloud-server.ts).
    ...SERVERS.map(({ nextcloudPort }) => ({
      command: `pnpm exec tsx e2e/fake-nextcloud-server.ts ${String(nextcloudPort)}`,
      url: `http://127.0.0.1:${String(nextcloudPort)}/health`,
      reuseExistingServer: false,
      timeout: 30_000,
    })),
    ...SERVERS.map(({ project, port, nextcloudPort }) => ({
      command: 'node apps/api/dist/main.js',
      url: `http://localhost:${String(port)}/api/health`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: String(port),
        LOG_LEVEL: 'warn',
        DATA_DIR: path.join(DATA_ROOT, project),
        WEB_DIST_DIR: 'apps/web/dist',
        PUBLIC_URL: `http://localhost:${String(port)}`,
        TRUST_PROXY: '127.0.0.1',
        QG_PASSWORD_HASH: TEST_PASSWORD_HASH,
        QG_SECRET_KEY: TEST_SECRET_KEY,
        NEXTCLOUD_URL: `http://127.0.0.1:${String(nextcloudPort)}`,
        NEXTCLOUD_USER: FAKE_NEXTCLOUD.user,
        NEXTCLOUD_APP_PASSWORD: FAKE_NEXTCLOUD.password,
        OPEN_METEO_URL: `http://127.0.0.1:${String(nextcloudPort)}`,
        NAVIDROME_URL: `http://127.0.0.1:${String(nextcloudPort)}`,
        NAVIDROME_USER: FAKE_NAVIDROME.user,
        NAVIDROME_PASSWORD: FAKE_NAVIDROME.password,
        WORK_HOURS_URL: `http://127.0.0.1:${String(nextcloudPort)}/macros/s/qg/exec`,
        WORK_HOURS_SECRET: FAKE_WORK_HOURS.secret,
        WORK_HOURS_DOCUMENTS: `${new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' }).slice(0, 4)}=${FAKE_WORK_HOURS.documentId}`,
        WALLET_API_URL: `http://127.0.0.1:${String(nextcloudPort)}/wallet`,
        WALLET_API_TOKEN: FAKE_WALLET.token,
        SOGI_SOURCE: 'file',
        SOGI_FILE: schoolFileFor(project),
      },
    })),
  ],
});
