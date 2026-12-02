import { Temporal } from 'temporal-polyfill';
import { APP_TIMEZONE, type IcsFeed, type IcsFeedInput } from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { randomToken, sha256Hex } from '../../lib/crypto';
import { AppError } from '../../lib/errors';
import type { TaskService } from '../tasks/service';
import type { CalendarService } from './calendars';
import { rowSeries, type EventService, type EventRow, type OverrideRow } from './events';
import { dateProperty, escapeText, serializeCalendar, timingProperties, utcStamp } from './ics';
import { addDays, localDateIn } from './recurrence';

interface FeedRow {
  id: number;
  name: string;
  token_hash: string;
  include_tasks: number;
  hide_details: number;
  calendar_ids: string | null;
  created_at: number;
  last_access_at: number | null;
  revoked_at: number | null;
}

/** Past events older than this are left out of the feed (recurring series are always in). */
const FEED_HISTORY_MS = 365 * 24 * 60 * 60 * 1000;
/** To-do due further ahead than this are left out (and keep date maths in range). */
const FEED_FUTURE_MS = 10 * 365 * 24 * 60 * 60 * 1000;
/** Completed to-do stay in the feed this long. */
const FEED_DONE_TASKS_MS = 30 * 24 * 60 * 60 * 1000;
/** Access time is recorded at most this often (phones poll a lot). */
const ACCESS_WRITE_INTERVAL_MS = 5 * 60 * 1000;

function toFeed(row: FeedRow): IcsFeed {
  return {
    id: row.id,
    name: row.name,
    includeTasks: row.include_tasks === 1,
    hideDetails: row.hide_details === 1,
    calendarIds: row.calendar_ids === null ? null : (JSON.parse(row.calendar_ids) as number[]),
    createdAt: new Date(row.created_at).toISOString(),
    lastAccessAt: row.last_access_at === null ? null : new Date(row.last_access_at).toISOString(),
  };
}

/**
 * Private, read-only .ics subscription URLs for phone calendars. The token lives only in the
 * URL given to the user once; the database keeps its SHA-256, so a stolen backup cannot be used
 * to read the calendar.
 */
export class IcsFeedService {
  constructor(
    private readonly deps: {
      database: DatabaseHandle;
      calendars: CalendarService;
      events: EventService;
      tasks: TaskService;
      publicOrigin: string;
      now: () => number;
    },
  ) {}

  private get sqlite() {
    return this.deps.database.sqlite;
  }

  private urlFor(token: string): string {
    return `${this.deps.publicOrigin}/ics/${token}.ics`;
  }

  private requireRow(id: number): FeedRow {
    const row = this.sqlite
      .prepare('SELECT * FROM ics_feeds WHERE id = ? AND revoked_at IS NULL')
      .get(id) as FeedRow | undefined;
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Feed non trovato.');
    return row;
  }

  private checkCalendars(input: IcsFeedInput): void {
    for (const id of input.calendarIds ?? []) this.deps.calendars.get(id);
  }

  list(): IcsFeed[] {
    const rows = this.sqlite
      .prepare('SELECT * FROM ics_feeds WHERE revoked_at IS NULL ORDER BY created_at')
      .all() as FeedRow[];
    return rows.map(toFeed);
  }

  create(input: IcsFeedInput): { feed: IcsFeed; url: string } {
    this.checkCalendars(input);
    const token = randomToken(32);
    const result = this.sqlite
      .prepare(
        `INSERT INTO ics_feeds (name, token_hash, include_tasks, hide_details, calendar_ids, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.name,
        sha256Hex(token),
        input.includeTasks ? 1 : 0,
        input.hideDetails ? 1 : 0,
        input.calendarIds === null ? null : JSON.stringify(input.calendarIds),
        this.deps.now(),
      );
    return {
      feed: toFeed(this.requireRow(Number(result.lastInsertRowid))),
      url: this.urlFor(token),
    };
  }

  update(id: number, input: IcsFeedInput): IcsFeed {
    this.requireRow(id);
    this.checkCalendars(input);
    this.sqlite
      .prepare(
        'UPDATE ics_feeds SET name = ?, include_tasks = ?, hide_details = ?, calendar_ids = ? WHERE id = ?',
      )
      .run(
        input.name,
        input.includeTasks ? 1 : 0,
        input.hideDetails ? 1 : 0,
        input.calendarIds === null ? null : JSON.stringify(input.calendarIds),
        id,
      );
    return toFeed(this.requireRow(id));
  }

  /** New address for the same feed: the old one stops working immediately. */
  regenerate(id: number): { feed: IcsFeed; url: string } {
    this.requireRow(id);
    const token = randomToken(32);
    this.sqlite
      .prepare('UPDATE ics_feeds SET token_hash = ?, last_access_at = NULL WHERE id = ?')
      .run(sha256Hex(token), id);
    return { feed: toFeed(this.requireRow(id)), url: this.urlFor(token) };
  }

  revoke(id: number): void {
    this.requireRow(id);
    this.sqlite
      .prepare('UPDATE ics_feeds SET revoked_at = ? WHERE id = ?')
      .run(this.deps.now(), id);
  }

  /** The calendar file for a token, or null if the token is unknown or revoked. */
  render(token: string): string | null {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const row = this.sqlite
      .prepare('SELECT * FROM ics_feeds WHERE token_hash = ? AND revoked_at IS NULL')
      .get(sha256Hex(token)) as FeedRow | undefined;
    if (!row) return null;
    const now = this.deps.now();
    if (row.last_access_at === null || now - row.last_access_at > ACCESS_WRITE_INTERVAL_MS) {
      this.sqlite.prepare('UPDATE ics_feeds SET last_access_at = ? WHERE id = ?').run(now, row.id);
    }
    const feed = toFeed(row);
    const calendarNames = new Map(
      this.deps.calendars.list().map((calendar) => [calendar.id, calendar.name]),
    );
    const components: string[][] = [];
    for (const event of this.deps.events.activeRows(feed.calendarIds)) {
      if (event.span_end !== null && event.span_end < now - FEED_HISTORY_MS) continue;
      components.push(
        ...this.eventComponents(event, feed, calendarNames.get(event.calendar_id) ?? '', now),
      );
    }
    if (feed.includeTasks) components.push(...this.taskComponents(feed, now));
    return serializeCalendar({
      name: feed.name,
      timeZone: APP_TIMEZONE,
      year: Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(APP_TIMEZONE).year,
      components,
    });
  }

  private eventComponents(
    row: EventRow,
    feed: IcsFeed,
    calendarName: string,
    now: number,
  ): string[][] {
    const series = rowSeries(row);
    const timeZone = row.time_zone;
    const uid = `${row.uid}@qg`;
    const common = (sequence: number) => [
      `UID:${uid}`,
      `DTSTAMP:${utcStamp(now)}`,
      `SEQUENCE:${String(sequence)}`,
      `CREATED:${utcStamp(row.created_at)}`,
      `LAST-MODIFIED:${utcStamp(row.updated_at)}`,
    ];
    const details = (title: string, description: string, location: string) => [
      `SUMMARY:${escapeText(title)}`,
      ...(feed.hideDetails
        ? ['CLASS:PRIVATE']
        : [
            ...(description ? [`DESCRIPTION:${escapeText(description)}`] : []),
            ...(location ? [`LOCATION:${escapeText(location)}`] : []),
          ]),
      ...(calendarName ? [`CATEGORIES:${escapeText(calendarName)}`] : []),
    ];
    const master = [
      'BEGIN:VEVENT',
      ...common(row.sequence),
      ...timingProperties(series.timing, timeZone),
      ...(row.rrule ? [`RRULE:${row.rrule}`] : []),
      ...(series.exdates.length > 0
        ? [
            series.timing.allDay
              ? `EXDATE;VALUE=DATE:${series.exdates.map((id) => id.replaceAll('-', '')).join(',')}`
              : `EXDATE:${series.exdates.map((id) => utcStamp(Date.parse(id))).join(',')}`,
          ]
        : []),
      ...details(row.title, row.description, row.location),
      'END:VEVENT',
    ];
    const overrides = row.rrule === null ? [] : this.deps.events.overridesOf(row.id);
    return [
      master,
      ...overrides.map((override) =>
        this.overrideComponent(row, override, common(row.sequence), details),
      ),
    ];
  }

  private overrideComponent(
    row: EventRow,
    override: OverrideRow,
    common: string[],
    details: (title: string, description: string, location: string) => string[],
  ): string[] {
    const timeZone = row.time_zone;
    const recurrenceId =
      row.all_day === 1
        ? dateProperty('RECURRENCE-ID', { date: override.recurrence_id }, timeZone)
        : dateProperty('RECURRENCE-ID', { ms: Date.parse(override.recurrence_id) }, timeZone);
    const timing =
      override.all_day === 1
        ? {
            allDay: true as const,
            startDate: override.start_date ?? '',
            endDate: override.end_date ?? '',
          }
        : { allDay: false as const, startAt: override.start_at ?? 0, endAt: override.end_at ?? 0 };
    return [
      'BEGIN:VEVENT',
      ...common,
      recurrenceId,
      ...timingProperties(timing, timeZone),
      ...details(
        override.title ?? row.title,
        override.description ?? row.description,
        override.location ?? row.location,
      ),
      'END:VEVENT',
    ];
  }

  /** To-do with a due date, as events: "☐ Title" while open, "✓ Title" when done. */
  private taskComponents(feed: IcsFeed, now: number): string[][] {
    const rows = this.deps.tasks
      .dueBetween(now - FEED_HISTORY_MS, now + FEED_FUTURE_MS)
      .filter((row) => row.completed_at === null || row.completed_at > now - FEED_DONE_TASKS_MS);
    return rows.map((row) => {
      const done = row.completed_at !== null;
      const timing =
        row.due_at !== null
          ? [
              dateProperty('DTSTART', { ms: row.due_at }, APP_TIMEZONE),
              dateProperty('DTEND', { ms: row.due_at }, APP_TIMEZONE),
            ]
          : [
              dateProperty(
                'DTSTART',
                { date: row.due_date ?? localDateIn(now, APP_TIMEZONE) },
                APP_TIMEZONE,
              ),
              dateProperty(
                'DTEND',
                { date: addDays(row.due_date ?? localDateIn(now, APP_TIMEZONE), 1) },
                APP_TIMEZONE,
              ),
            ];
      const notes = [row.project ? `Progetto: ${row.project}` : '', row.notes]
        .filter(Boolean)
        .join('\n\n');
      return [
        'BEGIN:VEVENT',
        `UID:task-${row.uid}@qg`,
        `DTSTAMP:${utcStamp(now)}`,
        `LAST-MODIFIED:${utcStamp(row.updated_at)}`,
        ...timing,
        `SUMMARY:${escapeText(`${done ? '✓' : '☐'} ${row.title}`)}`,
        ...(feed.hideDetails
          ? ['CLASS:PRIVATE']
          : notes
            ? [`DESCRIPTION:${escapeText(notes)}`]
            : []),
        'TRANSP:TRANSPARENT',
        'END:VEVENT',
      ];
    });
  }
}
