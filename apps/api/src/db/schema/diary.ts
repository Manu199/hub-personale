import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

const timestamps = {
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
};

/** User-managed categories (one per entry). */
export const categories = sqliteTable(
  'categories',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    color: text('color').notNull(),
    icon: text('icon').notNull(),
    sortOrder: integer('sort_order').notNull(),
    template: text('template').notNull().default(''),
    srsEnabled: integer('srs_enabled', { mode: 'boolean' }).notNull().default(false),
    ...timestamps,
  },
  (table) => [uniqueIndex('categories_name_unique').on(sql`${table.name} COLLATE NOCASE`)],
);

/**
 * Diary entries. `id` is the internal INTEGER key (stable rowid, required by the FTS5 external
 * content table); `uid` is the public, exportable identifier.
 * Private entries keep `title`/`body` NULL and store both in `encPayload` (sealed with the vault key).
 */
export const entries = sqliteTable(
  'entries',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    uid: text('uid').notNull().unique(),
    title: text('title'),
    body: text('body'),
    /** Normalized title used to resolve [[links]] (NULL when untitled or private). */
    titleKey: text('title_key'),
    occurredAt: integer('occurred_at', { mode: 'timestamp_ms' }).notNull(),
    /** Day in Europe/Rome (YYYY-MM-DD): heatmap and day grouping without timezone maths in SQL. */
    localDate: text('local_date').notNull(),
    categoryId: integer('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    isImportant: integer('is_important', { mode: 'boolean' }).notNull().default(false),
    isPinned: integer('is_pinned', { mode: 'boolean' }).notNull().default(false),
    needsReview: integer('needs_review', { mode: 'boolean' }).notNull().default(false),
    isPrivate: integer('is_private', { mode: 'boolean' }).notNull().default(false),
    encPayload: text('enc_payload'),
    ...timestamps,
    /** Set when moved to the trash; purged 30 days later. */
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
  },
  (table) => [
    index('entries_timeline_idx').on(table.deletedAt, table.occurredAt, table.id),
    index('entries_category_idx').on(table.categoryId),
    index('entries_local_date_idx').on(table.localDate),
    index('entries_title_key_idx').on(table.titleKey),
    check(
      'entries_private_payload',
      sql`(${table.isPrivate} = 0 AND ${table.encPayload} IS NULL) OR (${table.isPrivate} = 1 AND ${table.encPayload} IS NOT NULL AND ${table.title} IS NULL AND ${table.body} IS NULL)`,
    ),
  ],
);

/** Tag paths ("scuola/reti"); parents are implicit. */
export const tags = sqliteTable('tags', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  path: text('path').notNull().unique(),
});

export const entryTags = sqliteTable(
  'entry_tags',
  {
    entryId: integer('entry_id')
      .notNull()
      .references(() => entries.id, { onDelete: 'cascade' }),
    tagId: integer('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
    /** 'inline' = #hashtag in the text, 'manual' = added in the tag field. */
    source: text('source', { enum: ['inline', 'manual'] }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.entryId, table.tagId, table.source] }),
    index('entry_tags_tag_idx').on(table.tagId),
  ],
);

/** [[Links]] written in an entry, by normalized target title (resolved at read time). */
export const entryLinks = sqliteTable(
  'entry_links',
  {
    entryId: integer('entry_id')
      .notNull()
      .references(() => entries.id, { onDelete: 'cascade' }),
    targetKey: text('target_key').notNull(),
    /** The title as written, for display. */
    targetTitle: text('target_title').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.entryId, table.targetKey] }),
    index('entry_links_target_idx').on(table.targetKey),
  ],
);

export const savedFilters = sqliteTable('saved_filters', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  filter: text('filter', { mode: 'json' }).notNull(),
  sortOrder: integer('sort_order').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});

/**
 * Key material for private entries (one row, id = 1, once configured).
 * A random data key (DEK) encrypts the entries; it is stored twice, wrapped by a key derived from
 * the passphrase (Argon2id) and by one derived from the recovery key.
 */
export const vault = sqliteTable(
  'vault',
  {
    id: integer('id').primaryKey(),
    kdfSalt: text('kdf_salt').notNull(),
    kdfParams: text('kdf_params', { mode: 'json' }).notNull(),
    dekByPassphrase: text('dek_by_passphrase').notNull(),
    dekByRecoveryKey: text('dek_by_recovery_key').notNull(),
    ...timestamps,
  },
  (table) => [check('vault_single_row', sql`${table.id} = 1`)],
);
