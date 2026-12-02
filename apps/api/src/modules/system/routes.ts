import fs from 'node:fs';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  APP_NAME,
  APP_TIMEZONE,
  backupListSchema,
  backupSchema,
  healthSchema,
  systemStatusSchema,
} from '@qg/shared';
import type { AppConfig } from '../../config/env';
import type { DatabaseHandle } from '../../db/client';
import { getMigrationStatus } from '../../db/migrate';
import { AppError } from '../../lib/errors';
import type { BackupService } from '../backup/service';

export interface SystemRoutesOptions {
  config: AppConfig;
  database: DatabaseHandle;
  version: string;
  startedAt: Date;
  migrationsDir?: string;
  backups: BackupService;
}

export const systemRoutes: FastifyPluginAsyncZod<SystemRoutesOptions> = async (app, options) => {
  const { config, database, version, startedAt, migrationsDir, backups } = options;

  /** Liveness for the Docker healthcheck: public, and says nothing beyond "ok". */
  app.get(
    '/health',
    { config: { public: true, rateLimit: false }, schema: { response: { 200: healthSchema } } },
    async () => {
      if (!isDatabaseAlive(database)) {
        throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Il database non risponde.');
      }
      return { status: 'ok' as const };
    },
  );

  app.get('/system/status', { schema: { response: { 200: systemStatusSchema } } }, async () => {
    const { sqlite } = database;
    const ok = isDatabaseAlive(database);
    if (!ok) throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Il database non risponde.');

    const sqliteVersion = (sqlite.prepare('SELECT sqlite_version() AS v').get() as { v: string }).v;
    const journalMode = String(sqlite.pragma('journal_mode', { simple: true }));
    const now = new Date();

    return {
      app: {
        name: APP_NAME,
        version,
        environment: config.env,
        nodeVersion: process.version,
        startedAt: startedAt.toISOString(),
        uptimeSeconds: Math.max(0, Math.floor((now.getTime() - startedAt.getTime()) / 1000)),
      },
      database: {
        ok,
        sqliteVersion,
        journalMode,
        sizeBytes: databaseSize(database),
        migrations: getMigrationStatus(database, migrationsDir),
      },
      time: { now: now.toISOString(), timezone: APP_TIMEZONE },
    };
  });

  app.get('/system/backups', { schema: { response: { 200: backupListSchema } } }, async () =>
    backups.list(),
  );

  /** A manual backup; answers when it is on Nextcloud (or has failed: see `status`). */
  app.post(
    '/system/backups',
    { schema: { response: { 201: backupSchema } } },
    async (_request, reply) => reply.code(201).send(await backups.run('manual')),
  );
};

function isDatabaseAlive({ sqlite }: DatabaseHandle): boolean {
  if (!sqlite.open) return false;
  try {
    sqlite.prepare('SELECT 1').get();
    return true;
  } catch {
    return false;
  }
}

/** Main file plus WAL: together they are what a backup would copy. */
function databaseSize({ sqlite, filePath }: DatabaseHandle): number {
  if (filePath === ':memory:') {
    const pageCount = Number(sqlite.pragma('page_count', { simple: true }));
    const pageSize = Number(sqlite.pragma('page_size', { simple: true }));
    return pageCount * pageSize;
  }
  return [filePath, `${filePath}-wal`].reduce((total, file) => {
    try {
      return total + fs.statSync(file).size;
    } catch {
      return total;
    }
  }, 0);
}
