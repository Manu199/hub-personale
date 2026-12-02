import { index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Symbols followed on the Markets page, in the user's order. */
export const watchlist = sqliteTable('watchlist', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  symbol: text('symbol').notNull().unique(),
  name: text('name').notNull(),
  exchange: text('exchange').notNull(),
  currency: text('currency').notNull(),
  sortOrder: integer('sort_order').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});

/** Portfolio positions. Quantities and prices are decimal strings (never floats). */
export const positions = sqliteTable(
  'positions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    symbol: text('symbol').notNull(),
    quantity: text('quantity').notNull(),
    avgPrice: text('avg_price').notNull(),
    currency: text('currency').notNull(),
    note: text('note').notNull().default(''),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('positions_symbol_idx').on(table.symbol)],
);

/**
 * Price alerts. `armed` is false right after firing: a re-arming alert fires again only after
 * its condition has been false once (no notification every few seconds while it stays true).
 */
export const priceAlerts = sqliteTable(
  'price_alerts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    symbol: text('symbol').notNull(),
    kind: text('kind', { enum: ['above', 'below', 'change'] }).notNull(),
    threshold: text('threshold').notNull(),
    rearm: integer('rearm', { mode: 'boolean' }).notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    armed: integer('armed', { mode: 'boolean' }).notNull().default(true),
    lastTriggeredAt: integer('last_triggered_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('price_alerts_symbol_idx').on(table.symbol, table.active)],
);

/** Last known price of every followed symbol: it survives restarts and provider outages. */
export const quoteSnapshots = sqliteTable('quote_snapshots', {
  symbol: text('symbol').primaryKey(),
  price: real('price'),
  previousClose: real('previous_close'),
  currency: text('currency'),
  marketState: text('market_state').notNull(),
  provider: text('provider').notNull(),
  delayed: integer('delayed', { mode: 'boolean' }).notNull(),
  asOf: integer('as_of'),
  updatedAt: integer('updated_at').notNull(),
});
