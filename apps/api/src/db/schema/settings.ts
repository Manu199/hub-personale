import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Key/value store for user preferences (Home widgets, quick folders, notification channels…).
 * Values are JSON; each key's shape is validated by a zod schema in the module that owns it.
 */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});
