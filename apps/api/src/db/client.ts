import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';

export type DrizzleDb = BetterSQLite3Database<typeof schema>;

export interface DatabaseHandle {
  /** Raw driver, for PRAGMAs, FTS5 and the few queries Drizzle cannot express. */
  sqlite: Database.Database;
  db: DrizzleDb;
  /** Absolute file path, or ':memory:' in tests. */
  filePath: string;
  close(): void;
}

/**
 * Opens (creating if needed) the SQLite database with the PRAGMAs the whole app relies on.
 * Pass ':memory:' for tests.
 */
export function openDatabase(filePath: string): DatabaseHandle {
  const inMemory = filePath === ':memory:';
  if (!inMemory) fs.mkdirSync(path.dirname(filePath), { recursive: true });

  const sqlite = new Database(filePath);
  // WAL: readers never block the writer; ideal for one process serving SSE and API at once.
  if (!inMemory) sqlite.pragma('journal_mode = WAL');
  // NORMAL is durable in WAL mode except for the very last transaction on power loss.
  sqlite.pragma('synchronous = NORMAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');
  // Keep the WAL file from growing unbounded after large imports.
  sqlite.pragma('journal_size_limit = 67108864');

  return {
    sqlite,
    db: drizzle(sqlite, { schema }),
    filePath,
    close() {
      if (!sqlite.open) return;
      if (!inMemory) {
        // Let SQLite refresh its query planner statistics, then fold the WAL into the main file.
        sqlite.pragma('optimize');
        sqlite.pragma('wal_checkpoint(TRUNCATE)');
      }
      sqlite.close();
    },
  };
}
