import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Events imported from the school register (SOGI agenda): tests, homework, appointments. Kept
 * apart from `events`, which are the owner's own: a sync never reads or writes those.
 *
 * SOGI gives no id of its own (when an item does carry one, `sourceId` keeps it and the key is
 * built from it), so `key` is a SHA-256 of the data that identifies an event: Italian date,
 * normalized title and subject, plus an ordinal when the same day has several identical ones.
 * Timed events store UTC instants, all-day ones dates (`endDate` exclusive), like `events`;
 * `spanStart`/`spanEnd` (ms) bound both kinds so one range query serves them.
 */
export const schoolEvents = sqliteTable(
  'school_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    key: text('key').notNull().unique(),
    sourceId: text('source_id'),
    title: text('title').notNull(),
    subject: text('subject'),
    kind: text('kind', { enum: ['verifica', 'compito', 'appuntamento'] }).notNull(),
    /** Plain text from the HTML description (never the HTML itself). */
    description: text('description').notNull().default(''),
    allDay: integer('all_day', { mode: 'boolean' }).notNull(),
    startAt: integer('start_at'),
    endAt: integer('end_at'),
    startDate: text('start_date'),
    endDate: text('end_date'),
    spanStart: integer('span_start').notNull(),
    spanEnd: integer('span_end').notNull(),
    /** Colour the register gave the event ("#F2DEDE"), shown as a hint only. */
    sourceColor: text('source_color'),
    /** SHA-256 of the normalized content: tells an update from an unchanged event. */
    contentHash: text('content_hash').notNull(),
    /** The item as the register sent it, for troubleshooting the parser. */
    raw: text('raw', { mode: 'json' }).notNull(),
    firstSeenAt: integer('first_seen_at', { mode: 'timestamp_ms' }).notNull(),
    lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' }).notNull(),
    /** Set when a sync covering the event's date no longer returns it (purged after 30 days). */
    removedAt: integer('removed_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    index('school_events_span_idx').on(table.removedAt, table.spanStart, table.spanEnd),
    check(
      'school_events_timing',
      sql`(${table.allDay} = 1 AND ${table.startDate} IS NOT NULL AND ${table.endDate} IS NOT NULL AND ${table.startAt} IS NULL AND ${table.endAt} IS NULL) OR (${table.allDay} = 0 AND ${table.startAt} IS NOT NULL AND ${table.endAt} IS NOT NULL AND ${table.startDate} IS NULL AND ${table.endDate} IS NULL)`,
    ),
  ],
);
