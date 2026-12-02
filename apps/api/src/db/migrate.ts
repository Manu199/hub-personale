import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import type { DatabaseHandle } from './client';

/**
 * Resolves next to this module: `src/db/migrations` when run from source (tsx, Vitest),
 * `dist/migrations` in the bundle (tsup copies the folder there).
 */
export const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations', import.meta.url));

interface JournalEntry {
  idx: number;
  tag: string;
}

/** Applies every pending migration inside a transaction. Safe to call on every startup. */
export function runMigrations(handle: DatabaseHandle, migrationsDir = MIGRATIONS_DIR): void {
  migrate(handle.db, { migrationsFolder: migrationsDir });
}

export interface MigrationStatus {
  applied: number;
  latest: string | null;
}

/** How many migrations are applied and the tag (file name) of the most recent one. */
export function getMigrationStatus(
  handle: DatabaseHandle,
  migrationsDir = MIGRATIONS_DIR,
): MigrationStatus {
  const table = handle.sqlite
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'")
    .get();
  if (!table) return { applied: 0, latest: null };

  const row = handle.sqlite.prepare('SELECT COUNT(*) AS n FROM __drizzle_migrations').get() as {
    n: number;
  };
  const journal = readJournal(migrationsDir);
  const latest = row.n > 0 ? (journal[row.n - 1]?.tag ?? null) : null;
  return { applied: row.n, latest };
}

export function readJournal(migrationsDir: string): JournalEntry[] {
  const file = path.join(migrationsDir, 'meta', '_journal.json');
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { entries: JournalEntry[] };
  return [...parsed.entries].sort((a, b) => a.idx - b.idx);
}
