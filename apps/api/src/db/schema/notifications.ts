import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Browsers that accepted Web Push notifications. */
export const pushSubscriptions = sqliteTable('push_subscriptions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  userAgent: text('user_agent').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  lastOkAt: integer('last_ok_at', { mode: 'timestamp_ms' }),
  /** Consecutive failures; the subscription is dropped when the service says it is gone. */
  failCount: integer('fail_count').notNull().default(0),
});

/**
 * Browsers that have logged in successfully, identified by a long-lived random cookie (only its
 * SHA-256 is stored). A login from a browser not in this table triggers a "new device" alert.
 */
export const knownDevices = sqliteTable('known_devices', {
  idHash: text('id_hash').primaryKey(),
  userAgent: text('user_agent').notNull(),
  firstSeenAt: integer('first_seen_at', { mode: 'timestamp_ms' }).notNull(),
  lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' }).notNull(),
});
