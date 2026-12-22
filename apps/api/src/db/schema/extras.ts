import { blob, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Read-later links; title, description and preview image are read from the page when saved. */
export const bookmarks = sqliteTable(
  'bookmarks',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    url: text('url').notNull().unique(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    siteName: text('site_name').notNull().default(''),
    /** Small preview image (at most 512 KB), served by the API so the CSP stays strict. */
    image: blob('image', { mode: 'buffer' }),
    imageType: text('image_type'),
    /** JSON array of normalized tags. */
    tags: text('tags').notNull().default('[]'),
    previewFailed: integer('preview_failed', { mode: 'boolean' }).notNull().default(false),
    readAt: integer('read_at', { mode: 'timestamp_ms' }),
    /** Place chosen by dragging; null = newest first, above the others. */
    position: integer('position'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('bookmarks_read_idx').on(table.readAt, table.createdAt)],
);

/** Quick expenses in euro cents, on Italian calendar days. */
export const expenses = sqliteTable(
  'expenses',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    amountCents: integer('amount_cents').notNull(),
    category: text('category').notNull(),
    note: text('note').notNull().default(''),
    date: text('date').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
    /** «Copia su Wallet»: the Wallet record, once created. */
    walletRecordId: text('wallet_record_id'),
    /** null (not copied), 'pending' (to create or update), 'synced', 'failed' (refused). */
    walletState: text('wallet_state'),
    walletError: text('wallet_error'),
  },
  (table) => [
    index('expenses_date_idx').on(table.date),
    index('expenses_wallet_state_idx').on(table.walletState),
  ],
);

/** Wallet records to delete because their QG expense was deleted (retried until Wallet agrees). */
export const walletDeletions = sqliteTable('wallet_deletions', {
  recordId: text('record_id').primaryKey(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});

/** Personal tokens for POST /api/capture (iOS Shortcuts, Tasker, bots); only the hash is kept. */
export const captureTokens = sqliteTable('capture_tokens', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  hint: text('hint').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' }),
  lastUsedIp: text('last_used_ip'),
});

/** Homelab services checked every minute. */
export const services = sqliteTable('services', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  url: text('url').notNull(),
  /** Address opened from the Home quick links; null = no link. */
  openUrl: text('open_url'),
  skipTlsVerify: integer('skip_tls_verify', { mode: 'boolean' }).notNull().default(false),
  notify: integer('notify', { mode: 'boolean' }).notNull().default(true),
  sortOrder: integer('sort_order').notNull(),
  status: text('status', { enum: ['up', 'down', 'unknown'] })
    .notNull()
    .default('unknown'),
  /** Consecutive failed checks: "down" is declared after two, so one hiccup does not alert. */
  failures: integer('failures').notNull().default(0),
  latencyMs: integer('latency_ms'),
  lastError: text('last_error'),
  lastCheckedAt: integer('last_checked_at', { mode: 'timestamp_ms' }),
  lastChangeAt: integer('last_change_at', { mode: 'timestamp_ms' }),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});

/** One row per check, kept for a day (uptime and the history strip). */
export const serviceChecks = sqliteTable(
  'service_checks',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    serviceId: integer('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'cascade' }),
    checkedAt: integer('checked_at').notNull(),
    ok: integer('ok', { mode: 'boolean' }).notNull(),
    latencyMs: integer('latency_ms'),
  },
  (table) => [index('service_checks_idx').on(table.serviceId, table.checkedAt)],
);
