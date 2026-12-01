import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, type DatabaseHandle } from './client';
import { getMigrationStatus, runMigrations } from './migrate';

const handles: DatabaseHandle[] = [];
const tempDirs: string[] = [];

function open(file = ':memory:') {
  const handle = openDatabase(file);
  handles.push(handle);
  return handle;
}

afterEach(() => {
  for (const handle of handles.splice(0)) handle.close();
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('migrations', () => {
  it('reports nothing applied on a brand-new database', () => {
    expect(getMigrationStatus(open())).toEqual({ applied: 0, latest: null });
  });

  it('creates the schema and records the applied migrations', () => {
    const db = open();
    runMigrations(db);

    const tables = db.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all() as { name: string }[];
    expect(tables.map((t) => t.name)).toContain('settings');

    const status = getMigrationStatus(db);
    expect(status.applied).toBeGreaterThanOrEqual(1);
    expect(status.latest).toMatch(/^\d{4}_/);
  });

  it('is idempotent: running twice applies nothing new', () => {
    const db = open();
    runMigrations(db);
    const first = getMigrationStatus(db);
    runMigrations(db);
    expect(getMigrationStatus(db)).toEqual(first);
  });

  it('enables WAL, foreign keys and a busy timeout on file databases', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qg-db-'));
    tempDirs.push(dir);
    const db = open(path.join(dir, 'nested', 'qg.db'));

    expect(db.sqlite.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(db.sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(db.sqlite.pragma('busy_timeout', { simple: true })).toBe(5000);
    expect(fs.existsSync(path.join(dir, 'nested', 'qg.db'))).toBe(true);
  });

  it('closes cleanly and folds the WAL back into the main file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qg-db-'));
    tempDirs.push(dir);
    const file = path.join(dir, 'qg.db');
    const db = openDatabase(file);
    runMigrations(db);
    db.close();
    db.close(); // second close is a no-op

    const walSize = fs.existsSync(`${file}-wal`) ? fs.statSync(`${file}-wal`).size : 0;
    expect(walSize).toBe(0);
  });

  it('ships an FTS5-capable SQLite build (needed by the diary search)', () => {
    const db = open();
    expect(() =>
      db.sqlite.exec(
        "CREATE VIRTUAL TABLE fts_probe USING fts5(body, tokenize = 'unicode61 remove_diacritics 2')",
      ),
    ).not.toThrow();
    db.sqlite.prepare('INSERT INTO fts_probe (body) VALUES (?)').run('Perché è così');
    const hit = db.sqlite
      .prepare("SELECT body FROM fts_probe WHERE fts_probe MATCH 'perche'")
      .get();
    expect(hit).toEqual({ body: 'Perché è così' });
  });
});
