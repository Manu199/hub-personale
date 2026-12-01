import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { CSRF_HEADER } from '@qg/shared';
import { buildApp } from '../src/app';
import { loadConfig, type AppConfig } from '../src/config/env';
import { openDatabase, type DatabaseHandle } from '../src/db/client';
import { runMigrations } from '../src/db/migrate';
import { TEST_ENV, TEST_PASSWORD } from './fixtures';

/** A controllable clock: tests move time forward instead of sleeping. */
export class TestClock {
  constructor(public current = Date.UTC(2026, 11, 1, 20, 0, 0)) {}
  now = (): number => this.current;
  advance(ms: number): void {
    this.current += ms;
  }
}

export interface TestContext {
  app: FastifyInstance;
  database: DatabaseHandle;
  config: AppConfig;
  clock: TestClock;
  close(): Promise<void>;
}

export interface TestAppOptions {
  /** Environment overrides, e.g. `{ NODE_ENV: 'production' }`. */
  env?: Record<string, string>;
  /** Extra routes registered before the app is ready (to exercise error handling). */
  routes?: (app: FastifyInstance) => void;
  /** Reuse a database (to simulate a restart). */
  database?: DatabaseHandle;
  /** Start the clock at this instant (ms) instead of the default test date. */
  clockStart?: number;
}

/** A fully migrated app on an in-memory database, ready for `app.inject()`. */
export async function createTestApp(options: TestAppOptions = {}): Promise<TestContext> {
  const config = loadConfig({ ...TEST_ENV, ...options.env });
  const database = options.database ?? openDatabase(':memory:');
  runMigrations(database);
  const clock = new TestClock(options.clockStart);
  const app = await buildApp({
    config,
    database,
    version: '0.0.0-test',
    now: clock.now,
    globalBrakeDelayMs: 0,
  });
  options.routes?.(app);
  await app.ready();
  return {
    app,
    database,
    config,
    clock,
    async close() {
      await app.close();
      if (!options.database) database.close();
    },
  };
}

/** Headers every state-changing request from the web app carries. */
export const CSRF = { [CSRF_HEADER]: '1' } as const;

/** Extracts `name=value` pairs from Set-Cookie headers, ready for the `cookies` inject option. */
export function cookiesFrom(response: LightMyRequestResponse): Record<string, string> {
  const jar: Record<string, string> = {};
  for (const cookie of response.cookies) jar[cookie.name] = cookie.value;
  return jar;
}

export interface LoginOptions {
  password?: string;
  remember?: boolean;
  ip?: string;
}

export function postLogin(app: FastifyInstance, options: LoginOptions = {}) {
  return app.inject({
    method: 'POST',
    url: '/api/auth/login',
    headers: { ...CSRF, 'user-agent': 'vitest' },
    remoteAddress: options.ip ?? '127.0.0.1',
    payload: { password: options.password ?? TEST_PASSWORD, remember: options.remember ?? false },
  });
}

/** Logs in with the test password and returns the session cookies. */
export async function login(app: FastifyInstance, options: LoginOptions = {}) {
  const response = await postLogin(app, options);
  if (response.statusCode !== 200) {
    throw new Error(`login failed: ${String(response.statusCode)} ${response.body}`);
  }
  return cookiesFrom(response);
}

/** Creates a throw-away directory that looks like a Vite build output. */
export function createFakeWebDist(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qg-web-'));
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(
    path.join(dir, 'index.html'),
    '<!doctype html><title>QG</title><div id="root"></div>',
  );
  fs.writeFileSync(path.join(dir, 'assets', 'index-abc123.js'), 'console.log("qg")');
  fs.writeFileSync(path.join(dir, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  return dir;
}
