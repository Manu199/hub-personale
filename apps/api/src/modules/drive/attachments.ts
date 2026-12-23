import { pipeline, Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import type { FastifyBaseLogger } from 'fastify';
import { baseName, type Attachment } from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { attachmentKey, decryptStream } from '../../lib/block-cipher';
import { seal, unseal } from '../../lib/crypto';
import { AppError } from '../../lib/errors';
import type { VaultService } from '../diary/vault';
import { mimeFor } from './mime';
import type { DriveService } from './service';
import { ATTACHMENTS_ROOT, type UploadRow, type UploadService } from './uploads';

interface AttachmentRow {
  id: number;
  entry_id: number;
  nc_path: string;
  file_name: string;
  mime: string;
  size: number;
  encrypted: number;
  meta_enc: string | null;
  created_at: number;
}

/** The key id of an encrypted attachment is its upload id, which is also its file name. */
const keyIdOf = (row: AttachmentRow) => baseName(row.nc_path).replace(/\.bin$/, '');
const metaContext = (keyId: string) => `qg:attachment-meta:${keyId}`;

/**
 * Files attached to diary entries. They live on Nextcloud under /QG/Diario/Allegati/<entry>/;
 * for private entries they are encrypted (content, and name/type sealed in the database), and
 * can only be listed by name and opened while the private entries are unlocked.
 */
export class AttachmentService {
  constructor(
    private readonly deps: {
      database: DatabaseHandle;
      drive: DriveService;
      vault: VaultService;
      log: FastifyBaseLogger;
      now: () => number;
    },
  ) {}

  /** Set after construction (the upload service needs this one for its callback). */
  uploads: UploadService | null = null;

  private get sqlite() {
    return this.deps.database.sqlite;
  }

  private row(id: number): AttachmentRow {
    const row = this.sqlite.prepare('SELECT * FROM attachments WHERE id = ?').get(id) as
      AttachmentRow | undefined;
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Allegato non trovato.');
    return row;
  }

  private meta(row: AttachmentRow, dek: Buffer | null): { name: string; mime: string } {
    if (row.encrypted === 0) return { name: row.file_name, mime: row.mime };
    if (!dek || !row.meta_enc)
      return { name: 'Allegato privato', mime: 'application/octet-stream' };
    return JSON.parse(unseal(row.meta_enc, dek, metaContext(keyIdOf(row)))) as {
      name: string;
      mime: string;
    };
  }

  private toAttachment(row: AttachmentRow, dek: Buffer | null): Attachment {
    const meta = this.meta(row, dek);
    return {
      id: row.id,
      fileName: meta.name,
      mime: meta.mime,
      size: row.size,
      encrypted: row.encrypted === 1,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  list(entryId: number, sessionId: string): Attachment[] {
    const rows = this.sqlite
      .prepare('SELECT * FROM attachments WHERE entry_id = ? ORDER BY created_at, id')
      .all(entryId) as AttachmentRow[];
    const dek = this.deps.vault.key(sessionId);
    return rows.map((row) => this.toAttachment(row, dek));
  }

  /** Called when an attachment upload has been assembled on Nextcloud. */
  register(upload: UploadRow, sessionId: string): void {
    if (upload.entry_id === null) return;
    if (upload.encrypted === 1) {
      const dek = this.deps.vault.requireKey(sessionId);
      const name = this.uploads?.plainName(upload, dek) ?? 'allegato';
      this.sqlite
        .prepare(
          `INSERT INTO attachments (entry_id, nc_path, file_name, mime, size, encrypted, meta_enc, created_at)
           VALUES (?, ?, '', 'application/octet-stream', ?, 1, ?, ?)`,
        )
        .run(
          upload.entry_id,
          upload.dest_path,
          upload.size,
          seal(JSON.stringify({ name, mime: mimeFor(name) }), dek, metaContext(upload.id)),
          this.deps.now(),
        );
      return;
    }
    this.sqlite
      .prepare(
        `INSERT INTO attachments (entry_id, nc_path, file_name, mime, size, encrypted, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?)`,
      )
      .run(
        upload.entry_id,
        upload.dest_path,
        baseName(upload.dest_path),
        mimeFor(upload.file_name),
        upload.size,
        this.deps.now(),
      );
  }

  /** The file, decrypted on the fly if needed. */
  async open(
    id: number,
    sessionId: string,
    range?: string,
  ): Promise<{
    stream: Readable;
    name: string;
    mime: string;
    size: number;
    status: number;
    headers: Record<string, string>;
  }> {
    const row = this.row(id);
    const dek = row.encrypted === 1 ? this.deps.vault.requireKey(sessionId) : null;
    const meta = this.meta(row, dek);
    // Encrypted files are decrypted whole: no byte ranges for them.
    const response = await this.deps.drive.client.download(
      row.nc_path,
      row.encrypted === 1 ? undefined : range,
    );
    if (!response.body)
      throw new AppError(502, 'SERVICE_UNAVAILABLE', 'Nextcloud non ha restituito il file.');
    let stream = Readable.fromWeb(response.body as WebReadableStream<Uint8Array>);
    const headers: Record<string, string> = {};
    if (dek) {
      // Not pipe(): it leaves an error of the source (Nextcloud gone halfway) unhandled, which
      // would stop the whole server. The error reaches the reader through the decrypted stream.
      stream = pipeline(
        stream,
        decryptStream(attachmentKey(dek, keyIdOf(row)), keyIdOf(row)),
        () => undefined,
      );
      headers['Content-Length'] = String(row.size);
    } else {
      for (const name of ['Content-Length', 'Content-Range', 'Accept-Ranges']) {
        const value = response.headers.get(name);
        if (value) headers[name] = value;
      }
    }
    return {
      stream,
      name: meta.name,
      mime: meta.mime,
      size: row.size,
      status: response.status,
      headers,
    };
  }

  async delete(id: number): Promise<void> {
    const row = this.row(id);
    try {
      await this.deps.drive.client.remove(row.nc_path);
    } catch (error) {
      // Already gone from Nextcloud: still forget it here.
      if (!(error instanceof AppError && error.statusCode === 404)) throw error;
    }
    this.sqlite.prepare('DELETE FROM attachments WHERE id = ?').run(id);
  }

  /** After an entry is deleted for good: removes its folder on Nextcloud (best effort). */
  async removeEntryFolder(entryUid: string): Promise<void> {
    if (!this.deps.drive.configured) return;
    try {
      await this.deps.drive.client.remove(`${ATTACHMENTS_ROOT}/${entryUid}`);
    } catch (error) {
      if (!(error instanceof AppError && error.statusCode === 404)) {
        this.deps.log.warn({ err: error }, 'could not remove the attachments of a purged entry');
      }
    }
  }
}
