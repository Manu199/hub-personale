import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Reading position of the PDFs in the Nextcloud «Libri» folder, by Nextcloud file id. Rows stay
 * when a file disappears: restored from the trash it opens where it was left.
 */
export const bookProgress = sqliteTable('book_progress', {
  fileId: integer('file_id').primaryKey(),
  page: integer('page').notNull(),
  pages: integer('pages').notNull(),
  lastReadAt: integer('last_read_at', { mode: 'timestamp_ms' }).notNull(),
});

/** Pages marked by hand, with an optional note. */
export const bookBookmarks = sqliteTable(
  'book_bookmarks',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    fileId: integer('file_id').notNull(),
    page: integer('page').notNull(),
    note: text('note'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('book_bookmarks_file_idx').on(table.fileId, table.page)],
);
