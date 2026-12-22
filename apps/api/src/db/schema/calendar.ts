import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';

const timestamps = {
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
};

/** Calendars group events by colour (Scuola, Lavoro…); one day each maps to a CalDAV calendar. */
export const calendars = sqliteTable(
  'calendars',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    color: text('color').notNull(),
    sortOrder: integer('sort_order').notNull(),
    ...timestamps,
  },
  (table) => [uniqueIndex('calendars_name_unique').on(sql`${table.name} COLLATE NOCASE`)],
);

/**
 * Events and recurring series, modelled on iCalendar (UID, RRULE, EXDATE, SEQUENCE).
 * Timed events store UTC instants plus the IANA zone the recurrence is computed in; all-day
 * events store dates (`endDate` exclusive). `spanStart`/`spanEnd` bound every occurrence of the
 * series (spanEnd NULL = endless) so range queries skip series that cannot match.
 */
export const events = sqliteTable(
  'events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    uid: text('uid').notNull().unique(),
    calendarId: integer('calendar_id')
      .notNull()
      .references(() => calendars.id, { onDelete: 'restrict' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    location: text('location').notNull().default(''),
    allDay: integer('all_day', { mode: 'boolean' }).notNull(),
    startAt: integer('start_at'),
    endAt: integer('end_at'),
    startDate: text('start_date'),
    endDate: text('end_date'),
    timeZone: text('time_zone').notNull(),
    rrule: text('rrule'),
    /** Recurrence ids of deleted occurrences (EXDATE). */
    exdates: text('exdates', { mode: 'json' }).$type<string[]>().notNull().default([]),
    /** Minutes before the start (see remindersSchema). */
    reminders: text('reminders', { mode: 'json' }).$type<number[]>().notNull().default([]),
    sequence: integer('sequence').notNull().default(0),
    spanStart: integer('span_start').notNull(),
    spanEnd: integer('span_end'),
    ...timestamps,
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
  },
  (table) => [
    index('events_span_idx').on(table.deletedAt, table.spanStart, table.spanEnd),
    index('events_calendar_idx').on(table.calendarId),
    check(
      'events_timing',
      sql`(${table.allDay} = 1 AND ${table.startDate} IS NOT NULL AND ${table.endDate} IS NOT NULL AND ${table.startAt} IS NULL AND ${table.endAt} IS NULL) OR (${table.allDay} = 0 AND ${table.startAt} IS NOT NULL AND ${table.endAt} IS NOT NULL AND ${table.startDate} IS NULL AND ${table.endDate} IS NULL)`,
    ),
  ],
);

/**
 * One occurrence of a series edited on its own (iCalendar RECURRENCE-ID). Timing is always
 * stored in full; NULL text fields inherit the series' value.
 */
export const eventOverrides = sqliteTable(
  'event_overrides',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    eventId: integer('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    recurrenceId: text('recurrence_id').notNull(),
    title: text('title'),
    description: text('description'),
    location: text('location'),
    allDay: integer('all_day', { mode: 'boolean' }).notNull(),
    startAt: integer('start_at'),
    endAt: integer('end_at'),
    startDate: text('start_date'),
    endDate: text('end_date'),
    reminders: text('reminders', { mode: 'json' }).$type<number[]>(),
    ...timestamps,
  },
  (table) => [uniqueIndex('event_overrides_unique').on(table.eventId, table.recurrenceId)],
);

/** To-do; `parentId` makes a subtask (one level). Due on a date, at an instant, or never. */
export const tasks = sqliteTable(
  'tasks',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    uid: text('uid').notNull().unique(),
    parentId: integer('parent_id').references((): AnySQLiteColumn => tasks.id, {
      onDelete: 'cascade',
    }),
    title: text('title').notNull(),
    notes: text('notes').notNull().default(''),
    dueDate: text('due_date'),
    dueAt: integer('due_at'),
    priority: integer('priority').notNull().default(0),
    project: text('project'),
    completedAt: integer('completed_at', { mode: 'timestamp_ms' }),
    sortOrder: integer('sort_order').notNull().default(0),
    /** Place chosen by dragging; null = by due date and priority. */
    position: integer('position'),
    reminders: text('reminders', { mode: 'json' }).$type<number[]>().notNull().default([]),
    ...timestamps,
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
  },
  (table) => [
    index('tasks_parent_idx').on(table.parentId),
    index('tasks_due_date_idx').on(table.deletedAt, table.dueDate),
    index('tasks_due_at_idx').on(table.deletedAt, table.dueAt),
    check('tasks_single_due', sql`${table.dueDate} IS NULL OR ${table.dueAt} IS NULL`),
    check('tasks_priority', sql`${table.priority} BETWEEN 0 AND 3`),
  ],
);

/**
 * Reminders to send, planned ahead from events and tasks. The UNIQUE key makes planning
 * idempotent; `sentAt` records the outcome so a restart neither loses nor repeats them.
 */
export const reminderQueue = sqliteTable(
  'reminder_queue',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    sourceType: text('source_type', { enum: ['event', 'task'] }).notNull(),
    sourceUid: text('source_uid').notNull(),
    /** Recurrence id of the occurrence ('' for tasks and single events). */
    occurrenceKey: text('occurrence_key').notNull(),
    minutesBefore: integer('minutes_before').notNull(),
    fireAt: integer('fire_at').notNull(),
    sentAt: integer('sent_at'),
    /** sent · missed (server down for too long) · cancelled (source gone) · failed. */
    outcome: text('outcome', { enum: ['sent', 'missed', 'cancelled', 'failed'] }),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    // fire_at is part of the key: if an event moves after its reminder went out, the reminder
    // for the new time is a different one and is sent too.
    uniqueIndex('reminder_queue_unique').on(
      table.sourceType,
      table.sourceUid,
      table.occurrenceKey,
      table.minutesBefore,
      table.fireAt,
    ),
    index('reminder_queue_due_idx').on(table.sentAt, table.fireAt),
  ],
);

/** Private subscription URLs for phone calendars; only the token's SHA-256 is stored. */
export const icsFeeds = sqliteTable('ics_feeds', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  includeTasks: integer('include_tasks', { mode: 'boolean' }).notNull(),
  hideDetails: integer('hide_details', { mode: 'boolean' }).notNull(),
  calendarIds: text('calendar_ids', { mode: 'json' }).$type<number[] | null>(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  lastAccessAt: integer('last_access_at', { mode: 'timestamp_ms' }),
  revokedAt: integer('revoked_at', { mode: 'timestamp_ms' }),
});
