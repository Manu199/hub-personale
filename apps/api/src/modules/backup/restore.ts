import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import Database from 'better-sqlite3';
import { openDatabase } from '../../db/client';
import { MIGRATIONS_DIR, readJournal } from '../../db/migrate';
import { fileStampInRome } from '../../lib/time';
import { verifyDatabaseFile } from './service';

export class RestoreError extends Error {}

export interface RestoreResult {
  /** Where the database that was replaced has been kept. */
  previousCopy: string | null;
  /** Migrations in the restored file (older backups are upgraded at the next start). */
  migrations: number;
}

/**
 * Replaces the database file with a backup (`.sqlite.gz` from Nextcloud or a plain `.sqlite`).
 * The server must be stopped. The current database is checkpointed and kept next to it as
 * `qg.db.before-restore-<date>`, so a restore can itself be undone.
 */
export async function restoreDatabase(
  source: string,
  databasePath: string,
  migrationsDir: string = MIGRATIONS_DIR,
  now: number = Date.now(),
): Promise<RestoreResult> {
  if (!fs.existsSync(source)) throw new RestoreError(`File non trovato: ${source}`);
  const dir = path.dirname(databasePath);
  fs.mkdirSync(dir, { recursive: true });
  const incoming = path.join(dir, `restore-${String(now)}.tmp`);
  try {
    if (source.endsWith('.gz')) {
      await pipeline(fs.createReadStream(source), createGunzip(), fs.createWriteStream(incoming));
    } else {
      fs.copyFileSync(source, incoming);
    }
    try {
      verifyDatabaseFile(incoming);
    } catch (error) {
      throw new RestoreError(error instanceof Error ? error.message : String(error));
    }

    // A backup made by a newer QG has migrations this version does not know.
    const known = readJournal(migrationsDir).length;
    const restored = new Database(incoming, { readonly: true });
    let migrations: number;
    try {
      const table = restored
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'",
        )
        .get();
      if (!table) throw new RestoreError('Il file non è un backup di QG.');
      migrations = (
        restored.prepare('SELECT count(*) AS n FROM __drizzle_migrations').get() as { n: number }
      ).n;
    } finally {
      restored.close();
    }
    if (migrations > known) {
      throw new RestoreError(
        `Il backup viene da una versione più recente di QG (${String(migrations)} migrazioni, questa ne conosce ${String(known)}): aggiorna QG prima di ripristinarlo.`,
      );
    }

    let previousCopy: string | null = null;
    if (fs.existsSync(databasePath)) {
      // Fold the WAL into the main file so the kept copy is complete on its own.
      const current = openDatabase(databasePath);
      current.sqlite.pragma('wal_checkpoint(TRUNCATE)');
      current.sqlite.close();
      previousCopy = `${databasePath}.before-restore-${fileStampInRome(now).replace(' ', '-')}`;
      fs.renameSync(databasePath, previousCopy);
    }
    for (const suffix of ['-wal', '-shm']) fs.rmSync(`${databasePath}${suffix}`, { force: true });
    fs.renameSync(incoming, databasePath);
    return { previousCopy, migrations };
  } finally {
    fs.rmSync(incoming, { force: true });
  }
}
