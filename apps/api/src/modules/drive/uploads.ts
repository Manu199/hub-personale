import { Readable } from 'node:stream';
import type { FastifyBaseLogger } from 'fastify';
import type { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { UPLOAD_CHUNK_SIZE, type Upload, type uploadCreateSchema } from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import {
  BLOCK_SIZE,
  attachmentKey,
  blockCount,
  encryptStream,
  encryptedLength,
} from '../../lib/block-cipher';
import { seal, unseal } from '../../lib/crypto';
import { AppError } from '../../lib/errors';
import type { VaultService } from '../diary/vault';
import type { DriveService } from './service';

type UploadCreateData = z.output<typeof uploadCreateSchema>;

/** Nextcloud drops upload folders after 24 h of inactivity: stop trusting ours after 23 h. */
const UPLOAD_TTL_MS = 23 * 60 * 60 * 1000;
/** Finished or abandoned uploads are kept a week (for diagnostics), then forgotten. */
const UPLOAD_HISTORY_MS = 7 * 24 * 60 * 60 * 1000;
export const ATTACHMENTS_ROOT = '/QG/Diario/Allegati';

export interface UploadRow {
  id: string;
  dest_path: string;
  file_name: string;
  size: number;
  chunk_size: number;
  chunk_count: number;
  received: string;
  fingerprint: string;
  last_modified: number;
  entry_id: number | null;
  encrypted: number;
  status: 'active' | 'done' | 'aborted' | 'failed';
  error: string | null;
  expires_at: number;
  created_at: number;
  updated_at: number;
}

/** Context binding the sealed name of a private attachment to its upload/attachment id. */
export const attachmentNameContext = (id: string) => `qg:attachment-meta:${id}`;

/**
 * Chunked uploads to Nextcloud (chunked upload v2). The browser sends 10 MiB chunks; each one is
 * streamed straight to Nextcloud (never held whole in memory) and recorded, so an interrupted
 * upload resumes from the missing chunks — also after a page reload, thanks to the fingerprint.
 * Attachments of private diary entries are encrypted on the way, block by block.
 */
export class UploadService {
  private readonly completing = new Map<string, Promise<Upload>>();

  constructor(
    private readonly deps: {
      database: DatabaseHandle;
      drive: DriveService;
      vault: VaultService;
      log: FastifyBaseLogger;
      now: () => number;
      /** Called when an attachment upload completes (registers it on the entry). */
      onAttachmentUploaded: (row: UploadRow, sessionId: string) => void;
    },
  ) {}

  private get sqlite() {
    return this.deps.database.sqlite;
  }

  private row(id: string): UploadRow {
    const row = this.sqlite.prepare('SELECT * FROM uploads WHERE id = ?').get(id) as
      UploadRow | undefined;
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Caricamento non trovato.');
    return row;
  }

  private active(id: string): UploadRow {
    const row = this.row(id);
    if (row.status !== 'active') {
      throw new AppError(
        409,
        'CONFLICT',
        row.status === 'done'
          ? 'Il caricamento è già completato.'
          : 'Il caricamento è stato interrotto: ricomincialo.',
      );
    }
    if (row.expires_at <= this.deps.now()) {
      this.fail(row, 'Caricamento scaduto: Nextcloud lo ha scartato dopo 24 ore di inattività.');
      throw new AppError(409, 'CONFLICT', 'Caricamento scaduto: ricomincialo.');
    }
    return row;
  }

  toUpload(row: UploadRow, plainName?: string): Upload {
    return {
      id: row.id,
      destPath: row.encrypted === 1 ? '' : row.dest_path,
      fileName: row.encrypted === 1 ? (plainName ?? 'Allegato privato') : row.file_name,
      size: row.size,
      chunkSize: row.chunk_size,
      chunkCount: row.chunk_count,
      received: JSON.parse(row.received) as number[],
      status: row.status,
      error: row.error,
      expiresAt: new Date(row.expires_at).toISOString(),
    };
  }

  get(id: string): Upload {
    return this.toUpload(this.row(id));
  }

  /**
   * Starts an upload, or returns the unfinished one with the same fingerprint and destination
   * (resume). `entry` is the diary entry for attachments.
   */
  async create(
    input: UploadCreateData,
    entry: { id: number; uid: string; private: boolean } | null,
    sessionId: string,
  ): Promise<Upload> {
    const now = this.deps.now();
    const folder = entry ? `${ATTACHMENTS_ROOT}/${entry.uid}` : input.folder;
    const existing = this.sqlite
      .prepare(
        `SELECT * FROM uploads WHERE fingerprint = ? AND status = 'active' AND expires_at > ?
           AND entry_id IS ? ORDER BY created_at DESC`,
      )
      .all(input.fingerprint, now, entry?.id ?? null) as UploadRow[];
    const resumable = existing.find(
      (row) =>
        row.size === input.size &&
        (entry !== null || row.dest_path.startsWith(`${folder === '/' ? '' : folder}/`)),
    );
    if (resumable) return this.toUpload(resumable, input.fileName);

    const encrypted = entry?.private ?? false;
    const id = randomUUID();
    if (encrypted) this.deps.vault.requireKey(sessionId);
    // Private attachments get a random name on Nextcloud: the real one is sealed in the DB.
    const destination = encrypted
      ? `${folder}/${id}.bin`
      : await this.deps.drive.freeDestination(folder, input.fileName);
    if (encrypted) await this.deps.drive.client.ensureFolder(folder);
    const chunkCount = Math.ceil(input.size / UPLOAD_CHUNK_SIZE);
    if (chunkCount > 0) await this.deps.drive.client.startChunked(id, destination);

    const fileName = encrypted
      ? seal(input.fileName, this.deps.vault.requireKey(sessionId), attachmentNameContext(id))
      : input.fileName;
    this.sqlite
      .prepare(
        `INSERT INTO uploads (id, dest_path, file_name, size, chunk_size, chunk_count, received, fingerprint,
           last_modified, entry_id, encrypted, status, expires_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, 'active', ?, ?, ?)`,
      )
      .run(
        id,
        destination,
        fileName,
        input.size,
        UPLOAD_CHUNK_SIZE,
        chunkCount,
        input.fingerprint,
        input.lastModified,
        entry?.id ?? null,
        encrypted ? 1 : 0,
        now + UPLOAD_TTL_MS,
        now,
        now,
      );
    return this.toUpload(this.row(id), input.fileName);
  }

  /** Plain length of chunk `n` (1-based). */
  private chunkLength(row: UploadRow, n: number): number {
    return n < row.chunk_count ? row.chunk_size : row.size - row.chunk_size * (row.chunk_count - 1);
  }

  /** Streams one chunk to Nextcloud. `length` is the request's Content-Length. */
  async putChunk(
    id: string,
    n: number,
    body: Readable,
    length: number,
    sessionId: string,
  ): Promise<Upload> {
    const row = this.active(id);
    if (n > row.chunk_count) throw new AppError(400, 'BAD_REQUEST', 'Numero di pezzo non valido.');
    const expected = this.chunkLength(row, n);
    if (length !== expected) {
      throw new AppError(
        400,
        'BAD_REQUEST',
        `Il pezzo ${String(n)} deve essere di ${String(expected)} byte.`,
      );
    }
    let stream: Readable = body;
    let sentLength = length;
    if (row.encrypted === 1) {
      const key = attachmentKey(this.deps.vault.requireKey(sessionId), row.id);
      const firstBlock = ((n - 1) * row.chunk_size) / BLOCK_SIZE;
      stream = body.pipe(encryptStream(key, row.id, firstBlock, blockCount(row.size)));
      sentLength = encryptedLength(length);
    }
    const total = row.encrypted === 1 ? encryptedLength(row.size) : row.size;
    try {
      await this.deps.drive.client.putChunk(
        row.id,
        n,
        { stream: Readable.toWeb(stream) as ReadableStream<Uint8Array>, length: sentLength },
        row.dest_path,
        total,
      );
    } catch (error) {
      body.resume(); // drain what the browser is still sending
      throw error;
    }
    const now = this.deps.now();
    this.sqlite.transaction(() => {
      const current = this.row(id);
      const received = new Set(JSON.parse(current.received) as number[]);
      received.add(n);
      this.sqlite
        .prepare('UPDATE uploads SET received = ?, expires_at = ?, updated_at = ? WHERE id = ?')
        .run(JSON.stringify([...received].sort((a, b) => a - b)), now + UPLOAD_TTL_MS, now, id);
    })();
    return this.get(id);
  }

  /**
   * Assembles the file on Nextcloud and checks its final size. Safe to repeat: when the answer got
   * lost, a second call joins the first one or finds its result.
   */
  complete(id: string, sessionId: string): Promise<Upload> {
    const running = this.completing.get(id);
    if (running) return running;
    const work = this.assemble(id, sessionId).finally(() => this.completing.delete(id));
    this.completing.set(id, work);
    return work;
  }

  private async assemble(id: string, sessionId: string): Promise<Upload> {
    const previous = this.row(id);
    if (previous.status === 'done') return this.completed(previous, sessionId);
    const row = this.active(id);
    const received = new Set(JSON.parse(row.received) as number[]);
    const missing: number[] = [];
    for (let n = 1; n <= row.chunk_count; n += 1) if (!received.has(n)) missing.push(n);
    if (missing.length > 0) {
      throw new AppError(
        409,
        'CONFLICT',
        `Mancano ancora ${String(missing.length)} pezzi del file.`,
      );
    }
    const client = this.deps.drive.client;
    const total = row.encrypted === 1 ? encryptedLength(row.size) : row.size;
    if (row.chunk_count === 0) {
      // Empty file: nothing to assemble, a plain PUT is enough.
      let bytes = new Uint8Array();
      if (row.encrypted === 1) {
        const key = attachmentKey(this.deps.vault.requireKey(sessionId), row.id);
        const sealed = Readable.from([Buffer.alloc(0)]).pipe(encryptStream(key, row.id, 0, 1));
        bytes = new Uint8Array(Buffer.concat(await sealed.toArray()));
      }
      await client.put(row.dest_path, { stream: bytes, length: bytes.length });
    } else {
      try {
        await client.finishChunked(row.id, row.dest_path, total, row.last_modified);
      } catch (error) {
        // The chunks are gone once assembled: an earlier attempt may have got that far.
        if (!(error instanceof AppError && error.statusCode === 404)) throw error;
        if ((await client.stat(row.dest_path))?.size !== total) throw error;
      }
    }
    const stored = await client.stat(row.dest_path);
    if (stored?.size !== total) {
      this.fail(row, 'Dimensione finale diversa da quella attesa.');
      throw new AppError(
        502,
        'SERVICE_UNAVAILABLE',
        'Il file su Nextcloud non ha la dimensione attesa: ricaricalo.',
      );
    }
    const now = this.deps.now();
    // Together: if the entry cannot take the file (private entries locked meanwhile), the upload
    // stays open and can be completed again.
    this.sqlite.transaction(() => {
      this.active(id); // not cancelled while Nextcloud was working
      this.sqlite
        .prepare("UPDATE uploads SET status = 'done', updated_at = ? WHERE id = ?")
        .run(now, id);
      const done = this.row(id);
      if (done.entry_id !== null) this.deps.onAttachmentUploaded(done, sessionId);
    })();
    return this.completed(this.row(id), sessionId);
  }

  private completed(row: UploadRow, sessionId: string): Upload {
    return this.toUpload(
      row,
      row.encrypted === 1 ? this.plainName(row, this.deps.vault.requireKey(sessionId)) : undefined,
    );
  }

  async abort(id: string): Promise<void> {
    const row = this.row(id);
    if (row.status !== 'active') return;
    this.sqlite
      .prepare("UPDATE uploads SET status = 'aborted', updated_at = ? WHERE id = ?")
      .run(this.deps.now(), id);
    if (row.chunk_count > 0) {
      try {
        await this.deps.drive.client.abortChunked(id);
      } catch (error) {
        // Nextcloud cleans up abandoned upload folders after 24 h anyway.
        this.deps.log.warn({ err: error }, 'could not abort upload on nextcloud');
      }
    }
  }

  private fail(row: UploadRow, message: string): void {
    this.sqlite
      .prepare("UPDATE uploads SET status = 'failed', error = ?, updated_at = ? WHERE id = ?")
      .run(message, this.deps.now(), row.id);
  }

  /** The original name of a private attachment's upload (needs the vault unlocked). */
  plainName(row: UploadRow, dek: Buffer): string {
    return row.encrypted === 1
      ? unseal(row.file_name, dek, attachmentNameContext(row.id))
      : row.file_name;
  }

  /** Marks expired uploads as failed and forgets old ones. */
  cleanup(): void {
    const now = this.deps.now();
    this.sqlite
      .prepare(
        "UPDATE uploads SET status = 'failed', error = 'Caricamento scaduto.', updated_at = ? WHERE status = 'active' AND expires_at <= ?",
      )
      .run(now, now);
    this.sqlite
      .prepare("DELETE FROM uploads WHERE status != 'active' AND updated_at < ?")
      .run(now - UPLOAD_HISTORY_MS);
  }
}
