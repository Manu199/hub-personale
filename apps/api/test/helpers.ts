import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { loadConfig, type AppConfig } from '../src/config/env';
import { openDatabase, type DatabaseHandle } from '../src/db/client';
import { runMigrations } from '../src/db/migrate';

export interface TestContext {
  app: FastifyInstance;
  database: DatabaseHandle;
  config: AppConfig;
  close(): Promise<void>;
}

export interface TestAppOptions {
  /** Environment overrides, e.g. `{ NODE_ENV: 'production' }`. */
  env?: Record<string, string>;
  /** Extra routes registered before the app is ready (to exercise error handling). */
  routes?: (app: FastifyInstance) => void;
}

/** A fully migrated app on an in-memory database, ready for `app.inject()`. */
export async function createTestApp(options: TestAppOptions = {}): Promise<TestContext> {
  const config = loadConfig({ NODE_ENV: 'test', ...options.env });
  const database = openDatabase(':memory:');
  runMigrations(database);
  const app = await buildApp({ config, database, version: '0.0.0-test' });
  options.routes?.(app);
  await app.ready();
  return {
    app,
    database,
    config,
    async close() {
      await app.close();
      database.close();
    },
  };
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
