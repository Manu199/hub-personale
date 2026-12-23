import { pipeline, Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import type { FastifyBaseLogger } from 'fastify';
import { z } from 'zod';
import { baseName, type Attachment } from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { attachmentKey, decryptStream } from '../../lib/block-cipher';
import { seal, unseal } from '../../lib/crypto';
import { AppError } from '../../lib/errors';
import type { VaultService } from '../diary/vault';
import { getSetting, setSetting } from '../settings/repo';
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

/** Uids of deleted entries whose folder is still to be removed from Nextcloud. */
const PENDING_KEY = 'drive.foldersToRemove';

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
  private removing = false;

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

  /**
   * After entries are deleted for good: their folders on Nextcloud go too. They are noted down
   * first, so the ones Nextcloud cannot delete now are tried again at every cleanup.
   */
  async removeEntryFolders(entryUids: readonly string[]): Promise<void> {
    if (!this.deps.drive.configured) return;
    this.savePending([...new Set([...this.pending(), ...entryUids])]);
    await this.removePendingFolders();
  }

  async removePendingFolders(): Promise<void> {
    if (this.removing || !this.deps.drive.configured) return;
    this.removing = true;
    try {
      for (let [uid] = this.pending(); uid !== undefined; [uid] = this.pending()) {
        // Imported again meanwhile: the folder belongs to a living entry.
        const alive = this.sqlite.prepare('SELECT 1 FROM entries WHERE uid = ?').get(uid);
        if (!alive) await this.removeFolder(uid);
        this.savePending(this.pending().filter((item) => item !== uid));
      }
    } catch (error) {
      this.deps.log.warn({ err: error }, 'could not remove the attachments of a purged entry');
    } finally {
      this.removing = false;
    }
  }

  private async removeFolder(entryUid: string): Promise<void> {
    try {
      await this.deps.drive.client.remove(`${ATTACHMENTS_ROOT}/${entryUid}`);
    } catch (error) {
      // Most entries have no attachments, hence no folder.
      if (!(error instanceof AppError && error.statusCode === 404)) throw error;
    }
  }

  private pending(): string[] {
    return getSetting(this.deps.database.db, PENDING_KEY, z.array(z.string()), []);
  }

  private savePending(uids: string[]): void {
    setSetting(this.deps.database.db, PENDING_KEY, uids, new Date(this.deps.now()));
  }
}
