import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { createGzip } from 'node:zlib';
import Database from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';
import {
  addDays,
  BACKUP_FOLDER,
  BACKUP_RETENTION,
  isoWeekday,
  type Backup,
  type BackupKind,
  type BackupList,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { AppError } from '../../lib/errors';
import { fileStampInRome, fromRomeWallTime, localDateOf } from '../../lib/time';
import type { DriveService } from '../drive/service';
import type { NotificationService } from '../notifications/service';

/** The nightly backup runs at 03:30 Italian time (see the job in app.ts). */
export const NIGHTLY_HOUR = 3;
export const NIGHTLY_MINUTE = 30;
const FILE_KIND: Record<BackupKind, string> = {
  daily: 'giornaliero',
  weekly: 'settimanale',
  manual: 'manuale',
};
const HOUR_MS = 3_600_000;

interface BackupRow {
  id: number;
  kind: BackupKind;
  status: 'running' | 'ok' | 'failed';
  started_at: number;
  finished_at: number | null;
  file_name: string | null;
  size_bytes: number | null;
  error: string | null;
}

export interface BackupDeps {
  database: DatabaseHandle;
  drive: DriveService;
  notifications: NotificationService;
  log: FastifyBaseLogger;
  now: () => number;
  /** Working folder for the copy being compressed; it also keeps the latest backup locally. */
  workDir: string;
}

/**
 * Backups of the SQLite database on Nextcloud: a consistent copy (`VACUUM INTO`, safe while the
 * app runs), checked with `quick_check`, gzipped and uploaded to /QG/Backup. Nightly runs keep
 * 7 daily and 4 weekly (Sunday) copies; manual ones keep the last 5. The latest copy also stays
 * in the data folder, for when Nextcloud is the thing that broke.
 */
export class BackupService {
  private current: Promise<Backup> | null = null;

  constructor(private readonly deps: BackupDeps) {
    // A backup interrupted by a restart will never finish.
    this.sqlite
      .prepare(
        `UPDATE backups SET status = 'failed', finished_at = ?, error = ? WHERE status = 'running'`,
      )
      .run(this.deps.now(), 'Interrotto da un riavvio del server.');
  }

  private get sqlite() {
    return this.deps.database.sqlite;
  }

  private toBackup(row: BackupRow): Backup {
    return {
      id: row.id,
      kind: row.kind,
      status: row.status,
      startedAt: new Date(row.started_at).toISOString(),
      finishedAt: row.finished_at === null ? null : new Date(row.finished_at).toISOString(),
      fileName: row.file_name,
      sizeBytes: row.size_bytes,
      error: row.error,
    };
  }

  list(): BackupList {
    const rows = this.sqlite
      .prepare('SELECT * FROM backups ORDER BY started_at DESC, id DESC LIMIT 50')
      .all() as BackupRow[];
    return {
      configured: this.deps.drive.configured,
      folder: BACKUP_FOLDER,
      nextRunAt: new Date(this.nextRunAt()).toISOString(),
      backups: rows.map((row) => this.toBackup(row)),
    };
  }

  private nextRunAt(): number {
    const now = this.deps.now();
    const today = localDateOf(now);
    const tonight = fromRomeWallTime(today, NIGHTLY_HOUR, NIGHTLY_MINUTE);
    return tonight > now
      ? tonight
      : fromRomeWallTime(addDays(today, 1), NIGHTLY_HOUR, NIGHTLY_MINUTE);
  }

  /** Starts a backup; refused while another one is running. */
  run(kind: BackupKind): Promise<Backup> {
    if (this.current) {
      throw new AppError(409, 'CONFLICT', 'Un backup è già in corso: attendi che finisca.');
    }
    if (!this.deps.drive.configured) {
      throw new AppError(
        503,
        'NEXTCLOUD_NOT_CONFIGURED',
        'Il backup va su Nextcloud: imposta NEXTCLOUD_URL, NEXTCLOUD_USER e NEXTCLOUD_APP_PASSWORD nel file .env.',
      );
    }
    this.current = this.perform(kind).finally(() => {
      this.current = null;
    });
    return this.current;
  }

  /** The scheduled job: weekly on Sunday, daily otherwise. Never throws. */
  async nightly(): Promise<void> {
    if (!this.deps.drive.configured || this.current) return;
    const kind = isoWeekday(localDateOf(this.deps.now())) === 7 ? 'weekly' : 'daily';
    await this.run(kind);
  }

  /**
   * Hourly: if the server was off at 03:30 (or the night's backup failed), try again, at most
   * every 6 hours, until an automatic backup newer than 26 hours exists.
   */
  async catchUp(): Promise<void> {
    if (!this.deps.drive.configured || this.current) return;
    const now = this.deps.now();
    const lastOk = this.sqlite
      .prepare(
        `SELECT max(started_at) AS at FROM backups WHERE status = 'ok' AND kind IN ('daily', 'weekly')`,
      )
      .get() as { at: number | null };
    if (lastOk.at !== null && now - lastOk.at < 26 * HOUR_MS) return;
    const lastAttempt = this.sqlite
      .prepare(`SELECT max(started_at) AS at FROM backups WHERE kind IN ('daily', 'weekly')`)
      .get() as { at: number | null };
    if (lastAttempt.at !== null && now - lastAttempt.at < 6 * HOUR_MS) return;
    await this.nightly();
  }

  private async perform(kind: BackupKind): Promise<Backup> {
    const startedAt = this.deps.now();
    const id = Number(
      this.sqlite
        .prepare(`INSERT INTO backups (kind, status, started_at) VALUES (?, 'running', ?)`)
        .run(kind, startedAt).lastInsertRowid,
    );
    const stamp = fileStampInRome(startedAt).replace(' ', '-');
    const fileName = `qg-${stamp}-${FILE_KIND[kind]}.sqlite.gz`;
    const workDir = this.deps.workDir;
    const copyPath = path.join(workDir, fileName.replace(/\.gz$/, ''));
    const gzipPath = path.join(workDir, fileName);
    try {
      fs.mkdirSync(workDir, { recursive: true });
      fs.rmSync(copyPath, { force: true });
      // A transactionally consistent, defragmented copy, taken while the app keeps running.
      this.sqlite.prepare('VACUUM INTO ?').run(copyPath);
      verifyDatabaseFile(copyPath);
      await pipeline(
        fs.createReadStream(copyPath),
        createGzip({ level: 9 }),
        fs.createWriteStream(gzipPath),
      );
      const size = fs.statSync(gzipPath).size;
      const client = this.deps.drive.client;
      await client.ensureFolder(BACKUP_FOLDER);
      await client.put(
        `${BACKUP_FOLDER}/${fileName}`,
        {
          stream: Readable.toWeb(fs.createReadStream(gzipPath)) as WebReadableStream<Uint8Array>,
          length: size,
        },
        'application/gzip',
      );
      this.sqlite
        .prepare(
          `UPDATE backups SET status = 'ok', finished_at = ?, file_name = ?, size_bytes = ? WHERE id = ?`,
        )
        .run(this.deps.now(), fileName, size, id);
      this.keepOnlyLocal(fileName);
      await this.rotate(kind);
      this.deps.log.info({ fileName, size }, 'backup uploaded to Nextcloud');
    } catch (error) {
      const message =
        error instanceof AppError
          ? error.message
          : `Errore imprevisto: ${error instanceof Error ? error.message : String(error)}`;
      this.sqlite
        .prepare(`UPDATE backups SET status = 'failed', finished_at = ?, error = ? WHERE id = ?`)
        .run(this.deps.now(), message, id);
      fs.rmSync(gzipPath, { force: true });
      this.deps.log.error({ err: error }, 'backup failed');
      if (kind !== 'manual') {
        void this.deps.notifications
          .send({
            title: 'Backup non riuscito',
            body: `${message} Riproverò più tardi.`,
            url: '/impostazioni/backup',
            tag: 'backup',
            priority: 4,
          })
          .catch((sendError: unknown) => {
            this.deps.log.error({ err: sendError }, 'backup failure notification failed');
          });
      }
    } finally {
      fs.rmSync(copyPath, { force: true });
    }
    return this.toBackup(
      this.sqlite.prepare('SELECT * FROM backups WHERE id = ?').get(id) as BackupRow,
    );
  }

  /** The data folder keeps only the latest compressed backup. */
  private keepOnlyLocal(fileName: string): void {
    for (const name of fs.readdirSync(this.deps.workDir)) {
      if (name !== fileName && /^qg-.*\.sqlite(\.gz)?$/.test(name)) {
        fs.rmSync(path.join(this.deps.workDir, name), { force: true });
      }
    }
  }

  /** Deletes from Nextcloud the backups of this kind beyond the retention. */
  private async rotate(kind: BackupKind): Promise<void> {
    const old = this.sqlite
      .prepare(
        `SELECT * FROM backups WHERE kind = ? AND status = 'ok'
         ORDER BY started_at DESC, id DESC LIMIT -1 OFFSET ?`,
      )
      .all(kind, BACKUP_RETENTION[kind]) as BackupRow[];
    for (const row of old) {
      try {
        if (row.file_name) await this.deps.drive.client.remove(`${BACKUP_FOLDER}/${row.file_name}`);
      } catch (error) {
        // Already deleted by hand: forget it anyway. Anything else: retry at the next rotation.
        if (!(error instanceof AppError && error.statusCode === 404)) {
          this.deps.log.warn({ err: error, file: row.file_name }, 'old backup not deleted');
          continue;
        }
      }
      this.sqlite.prepare('DELETE FROM backups WHERE id = ?').run(row.id);
    }
  }

  /** Housekeeping: failed attempts older than 30 days. */
  cleanup(): void {
    this.sqlite
      .prepare(`DELETE FROM backups WHERE status = 'failed' AND started_at < ?`)
      .run(this.deps.now() - 30 * 24 * HOUR_MS);
  }
}

/** Throws unless the file is a readable SQLite database that passes `quick_check`. */
export function verifyDatabaseFile(file: string): void {
  let check: Database.Database | null = null;
  try {
    check = new Database(file, { readonly: true, fileMustExist: true });
    const result = check.pragma('quick_check', { simple: true });
    if (result !== 'ok') {
      throw new AppError(
        500,
        'INTERNAL_ERROR',
        `La copia del database è danneggiata (${String(result)}).`,
      );
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      500,
      'INTERNAL_ERROR',
      `Il file non è un database SQLite valido: ${error instanceof Error ? error.message : String(error)}`,
    );
  } finally {
    check?.close();
  }
}
