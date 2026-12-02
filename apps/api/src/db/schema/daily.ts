import { index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { entries } from './diary';

export const habits = sqliteTable('habits', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  icon: text('icon').notNull(),
  color: text('color').notNull(),
  frequency: text('frequency', { enum: ['daily', 'weekly'] }).notNull(),
  /** Daily: times per day. Weekly: times per week. */
  target: integer('target').notNull(),
  /** Bit mask of ISO weekdays (bit 0 = Monday … bit 6 = Sunday); 127 = every day. */
  weekdays: integer('weekdays').notNull(),
  sortOrder: integer('sort_order').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  archivedAt: integer('archived_at', { mode: 'timestamp_ms' }),
});

/** How many times a habit was done on a day (Italian calendar day). Rows with 0 are deleted. */
export const habitLogs = sqliteTable(
  'habit_logs',
  {
    habitId: integer('habit_id')
      .notNull()
      .references(() => habits.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    count: integer('count').notNull(),
  },
  (table) => [primaryKey({ columns: [table.habitId, table.date] })],
);

/**
 * Spaced-repetition cards made from diary entries. The FSRS memory state is kept in columns
 * (not a JSON blob) so the queue can be selected and ordered in SQL.
 */
export const cards = sqliteTable(
  'cards',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /** Also the FSRS card id. */
    uid: text('uid').notNull().unique(),
    entryId: integer('entry_id')
      .notNull()
      .references(() => entries.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['basic', 'cloze'] }).notNull(),
    front: text('front').notNull(),
    back: text('back').notNull(),
    clozeOrdinal: integer('cloze_ordinal'),
    /** Cloze siblings made from the same text. */
    groupId: text('group_id'),
    // FSRS state (ts-fsrs 6, FSRS-7 model).
    state: integer('state').notNull(),
    scheduleStatus: text('schedule_status').notNull(),
    dueAt: integer('due_at').notNull(),
    lastReviewAt: integer('last_review_at'),
    stability: real('stability').notNull(),
    stabilityFast: real('stability_fast').notNull(),
    difficulty: real('difficulty').notNull(),
    scheduledDays: real('scheduled_days').notNull(),
    learningStep: integer('learning_step').notNull(),
    reps: integer('reps').notNull(),
    lapses: integer('lapses').notNull(),
    suspended: integer('suspended', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    index('cards_due_idx').on(table.suspended, table.dueAt),
    index('cards_entry_idx').on(table.entryId),
    index('cards_group_idx').on(table.groupId),
  ],
);

/** One answer in a review session, with the card state before it (statistics and undo). */
export const cardReviews = sqliteTable(
  'card_reviews',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    cardId: integer('card_id')
      .notNull()
      .references(() => cards.id, { onDelete: 'cascade' }),
    rating: integer('rating').notNull(),
    reviewedAt: integer('reviewed_at').notNull(),
    /** Italian calendar day of the review. */
    localDate: text('local_date').notNull(),
    durationMs: integer('duration_ms').notNull(),
    /** FSRS state before the review (0 = new): new cards per day are counted from it. */
    previousState: integer('previous_state').notNull(),
    /** The whole card row before the review, restored by "annulla". */
    previous: text('previous', { mode: 'json' }).notNull(),
  },
  (table) => [
    index('card_reviews_card_idx').on(table.cardId),
    index('card_reviews_date_idx').on(table.localDate),
  ],
);

/** Nightly and manual backups of the database uploaded to Nextcloud. */
export const backups = sqliteTable('backups', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  kind: text('kind', { enum: ['daily', 'weekly', 'manual'] }).notNull(),
  status: text('status', { enum: ['running', 'ok', 'failed'] }).notNull(),
  startedAt: integer('started_at', { mode: 'timestamp_ms' }).notNull(),
  finishedAt: integer('finished_at', { mode: 'timestamp_ms' }),
  fileName: text('file_name'),
  sizeBytes: integer('size_bytes'),
  error: text('error'),
});
