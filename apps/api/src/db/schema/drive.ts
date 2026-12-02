import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { entries } from './diary';

/**
 * Chunked uploads in progress. `id` is also the name of the upload folder on Nextcloud
 * (chunked upload v2). `received` lists the chunks already stored, so an interrupted upload
 * resumes where it stopped; `fingerprint` (name + size + mtime) finds it again after a reload.
 */
export const uploads = sqliteTable(
  'uploads',
  {
    id: text('id').primaryKey(),
    destPath: text('dest_path').notNull(),
    fileName: text('file_name').notNull(),
    size: integer('size').notNull(),
    chunkSize: integer('chunk_size').notNull(),
    chunkCount: integer('chunk_count').notNull(),
    received: text('received', { mode: 'json' }).$type<number[]>().notNull().default([]),
    fingerprint: text('fingerprint').notNull(),
    lastModified: integer('last_modified').notNull(),
    /** Diary attachment: the entry it is for. */
    entryId: integer('entry_id').references(() => entries.id, { onDelete: 'cascade' }),
    /** Attachments of private entries are encrypted block by block before reaching Nextcloud. */
    encrypted: integer('encrypted', { mode: 'boolean' }).notNull().default(false),
    status: text('status', { enum: ['active', 'done', 'aborted', 'failed'] }).notNull(),
    error: text('error'),
    /** Nextcloud drops upload folders after 24 h of inactivity; we stop an hour earlier. */
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [index('uploads_fingerprint_idx').on(table.fingerprint, table.status)],
);

/** Files attached to diary entries, stored on Nextcloud under /QG/Diario/Allegati/<entry uid>/. */
export const attachments = sqliteTable(
  'attachments',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    entryId: integer('entry_id')
      .notNull()
      .references(() => entries.id, { onDelete: 'cascade' }),
    ncPath: text('nc_path').notNull(),
    /** Plain name, or empty for encrypted attachments (name and type are in `metaEnc`). */
    fileName: text('file_name').notNull(),
    mime: text('mime').notNull(),
    /** Size of the original (decrypted) file. */
    size: integer('size').notNull(),
    encrypted: integer('encrypted', { mode: 'boolean' }).notNull().default(false),
    /** Sealed JSON {name, mime} of an encrypted attachment. */
    metaEnc: text('meta_enc'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [index('attachments_entry_idx').on(table.entryId)],
);
