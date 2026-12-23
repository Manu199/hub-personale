import type { FastifyBaseLogger } from 'fastify';
import { ALL_DAY_REMINDER_HOUR, APP_TIMEZONE } from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import type { ChangeBus, SourceChange } from '../../lib/change-bus';
import { localDateIn, wallTimeMs, type Timing } from '../calendar/recurrence';
import type { EventService, ResolvedOccurrence } from '../calendar/events';
import type { NotificationService, Notification } from '../notifications/service';
import type { TaskRow, TaskService } from '../tasks/service';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** How far ahead reminders are written to the queue (re-planned every few minutes). */
export const PLAN_HORIZON_MS = 2 * DAY;
/** Longest offset a reminder can have (see remindersSchema): one week. */
const MAX_OFFSET_MS = 7 * DAY;
/** A reminder found overdue by more than this (server was down) is not sent any more. */
export const MISSED_GRACE_MS = 60 * MINUTE;
/** The first attempts follow one another (15 s apart), then one a minute until the grace ends. */
const QUICK_ATTEMPTS = 3;
const DISPATCH_BATCH = 50;
/** Handled reminders are kept this long (diagnostics), then deleted. */
const HISTORY_RETENTION_MS = 30 * DAY;

interface QueueRow {
  id: number;
  source_type: 'event' | 'task';
  source_uid: string;
  occurrence_key: string;
  minutes_before: number;
  fire_at: number;
  attempts: number;
  last_error: string | null;
}

const timeFormat = new Intl.DateTimeFormat('it-IT', {
  timeZone: APP_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
});
const dayFormat = new Intl.DateTimeFormat('it-IT', {
  timeZone: APP_TIMEZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

/** The instant a reminder offset refers to: the start, or 09:00 of the day for all-day items. */
export function reminderReference(timing: Timing, timeZone: string): number {
  return timing.allDay
    ? wallTimeMs(timing.startDate, ALL_DAY_REMINDER_HOUR, 0, timeZone)
    : timing.startAt;
}

function taskReference(row: TaskRow): number | null {
  if (row.due_at !== null) return row.due_at;
  if (row.due_date !== null)
    return wallTimeMs(row.due_date, ALL_DAY_REMINDER_HOUR, 0, APP_TIMEZONE);
  return null;
}

/** "oggi", "domani", or "lunedì 7 dicembre". */
function relativeDay(date: string, now: number): string {
  const today = localDateIn(now, APP_TIMEZONE);
  if (date === today) return 'oggi';
  if (date === localDateIn(now + DAY, APP_TIMEZONE)) return 'domani';
  return dayFormat.format(wallTimeMs(date, 12, 0, APP_TIMEZONE));
}

/**
 * Reminders for events and to-do. Planning writes the next two days of reminders to
 * `reminder_queue` (idempotent thanks to its UNIQUE key); dispatching sends what is due and
 * records the outcome. Both run from scheduled jobs; a change to an event or a task re-plans
 * just that item.
 */
export class ReminderService {
  constructor(
    private readonly deps: {
      database: DatabaseHandle;
      events: EventService;
      tasks: TaskService;
      notifications: NotificationService;
      bus: ChangeBus;
      log: FastifyBaseLogger;
      now: () => number;
    },
  ) {
    deps.bus.subscribe((change) => {
      this.replan(change);
    });
  }

  private get sqlite() {
    return this.deps.database.sqlite;
  }

  private enqueue(
    type: 'event' | 'task',
    uid: string,
    occurrenceKey: string,
    minutes: number,
    fireAt: number,
  ): void {
    this.sqlite
      .prepare(
        `INSERT OR IGNORE INTO reminder_queue (source_type, source_uid, occurrence_key, minutes_before, fire_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(type, uid, occurrenceKey, minutes, fireAt, this.deps.now());
  }

  private planOccurrence(occurrence: ResolvedOccurrence, from: number, to: number): void {
    const reference = reminderReference(occurrence.timing, occurrence.row.time_zone);
    for (const minutes of occurrence.reminders) {
      const fireAt = reference - minutes * MINUTE;
      if (fireAt >= from && fireAt < to) {
        this.enqueue('event', occurrence.row.uid, occurrence.recurrenceId ?? '', minutes, fireAt);
      }
    }
  }

  private planTask(row: TaskRow, from: number, to: number): void {
    const reference = taskReference(row);
    if (reference === null || row.completed_at !== null) return;
    for (const minutes of JSON.parse(row.reminders) as number[]) {
      const fireAt = reference - minutes * MINUTE;
      if (fireAt >= from && fireAt < to) this.enqueue('task', row.uid, '', minutes, fireAt);
    }
  }

  /** Queues every reminder firing in the next PLAN_HORIZON_MS. Returns the queue size. */
  planAll(): number {
    const now = this.deps.now();
    const until = now + PLAN_HORIZON_MS;
    this.sqlite.transaction(() => {
      for (const occurrence of this.deps.events.occurrencesBetween(
        now,
        until + MAX_OFFSET_MS + DAY,
      )) {
        this.planOccurrence(occurrence, now, until);
      }
      for (const row of this.deps.tasks.dueBetween(now, until + MAX_OFFSET_MS + DAY, {
        includeCompleted: false,
      })) {
        this.planTask(row, now, until);
      }
    })();
    return (
      this.sqlite
        .prepare('SELECT count(*) AS n FROM reminder_queue WHERE sent_at IS NULL')
        .get() as { n: number }
    ).n;
  }

  /** Drops the unsent reminders of one item and plans it again from its current state. */
  replan(change: SourceChange): void {
    const now = this.deps.now();
    const until = now + PLAN_HORIZON_MS;
    this.sqlite.transaction(() => {
      this.sqlite
        .prepare(
          'DELETE FROM reminder_queue WHERE source_type = ? AND source_uid = ? AND sent_at IS NULL',
        )
        .run(change.type, change.uid);
      if (change.type === 'event') {
        for (const occurrence of this.deps.events.occurrencesBetween(
          now,
          until + MAX_OFFSET_MS + DAY,
        )) {
          if (occurrence.row.uid === change.uid) this.planOccurrence(occurrence, now, until);
        }
      } else {
        const row = this.deps.tasks.findRow(change.uid);
        if (row?.deleted_at === null) this.planTask(row, now, until);
      }
    })();
  }

  /** Sends the reminders that are due. Returns how many were handled. */
  async dispatchDue(): Promise<number> {
    const now = this.deps.now();
    const rows = this.sqlite
      .prepare(
        'SELECT * FROM reminder_queue WHERE sent_at IS NULL AND fire_at <= ? ORDER BY fire_at LIMIT ?',
      )
      .all(now, DISPATCH_BATCH) as QueueRow[];
    for (const row of rows) {
      if (row.fire_at < now - MISSED_GRACE_MS) {
        if (row.attempts > 0) this.finish(row, 'failed', row.last_error);
        else this.finish(row, 'missed', null);
        continue;
      }
      const slowAttempts = row.attempts - QUICK_ATTEMPTS + 1;
      if (slowAttempts > 0 && now < row.fire_at + slowAttempts * MINUTE) continue;
      const notification = this.buildNotification(row, now);
      if (!notification) {
        this.finish(row, 'cancelled', null);
        continue;
      }
      if (!this.deps.notifications.hasChannels()) {
        this.finish(row, 'failed', 'Nessun canale di notifica configurato.');
        continue;
      }
      const report = await this.deps.notifications.send(notification);
      if (report.push.sent > 0 || report.ntfy === 'sent') {
        this.finish(row, 'sent', report.error);
      } else {
        this.sqlite
          .prepare('UPDATE reminder_queue SET attempts = attempts + 1, last_error = ? WHERE id = ?')
          .run(report.error, row.id);
      }
    }
    return rows.length;
  }

  private finish(
    row: QueueRow,
    outcome: 'sent' | 'missed' | 'cancelled' | 'failed',
    error: string | null,
  ): void {
    this.sqlite
      .prepare(
        'UPDATE reminder_queue SET sent_at = ?, outcome = ?, attempts = attempts + 1, last_error = ? WHERE id = ?',
      )
      .run(this.deps.now(), outcome, error, row.id);
    if (outcome === 'missed' || outcome === 'failed') {
      this.deps.log.warn({ source: row.source_type, outcome, error }, 'reminder not delivered');
    }
  }

  /**
   * The message for a queued reminder, built from the item's current state; null if the item
   * is gone, completed, or no longer has this reminder at this time (the queue lags behind).
   */
  private buildNotification(row: QueueRow, now: number): Notification | null {
    if (row.source_type === 'task') {
      const task = this.deps.tasks.findRow(row.source_uid);
      if (task?.deleted_at !== null || task.completed_at !== null) return null;
      const reference = taskReference(task);
      const reminders = JSON.parse(task.reminders) as number[];
      if (
        reference === null ||
        !reminders.includes(row.minutes_before) ||
        reference - row.minutes_before * MINUTE !== row.fire_at
      ) {
        return null;
      }
      const when =
        task.due_at !== null
          ? `Scade ${relativeDay(localDateIn(task.due_at, APP_TIMEZONE), now)} alle ${timeFormat.format(task.due_at)}`
          : `Scade ${relativeDay(task.due_date ?? '', now)}`;
      return {
        title: task.title,
        body: task.project ? `${when} · ${task.project}` : when,
        url: '/attivita',
        tag: `task-${task.uid}`,
        priority: 4,
      };
    }

    const event = this.deps.events.findRow(row.source_uid);
    if (event?.deleted_at !== null) return null;
    const occurrence = this.deps.events.occurrence(event, row.occurrence_key);
    if (!occurrence) return null;
    const reference = reminderReference(occurrence.timing, event.time_zone);
    if (
      !occurrence.reminders.includes(row.minutes_before) ||
      reference - row.minutes_before * MINUTE !== row.fire_at
    ) {
      return null;
    }
    const timing = occurrence.timing;
    const when = timing.allDay
      ? `${relativeDay(timing.startDate, now).replace(/^./, (c) => c.toUpperCase())}, tutto il giorno`
      : `${relativeDay(localDateIn(timing.startAt, event.time_zone), now).replace(/^./, (c) => c.toUpperCase())} alle ${timeFormat.format(timing.startAt)}`;
    const date = timing.allDay ? timing.startDate : localDateIn(timing.startAt, event.time_zone);
    return {
      title: occurrence.title,
      body: occurrence.location ? `${when} · ${occurrence.location}` : when,
      url: `/calendario?data=${date}`,
      tag: `event-${event.uid}-${occurrence.recurrenceId ?? ''}`,
      priority: 4,
    };
  }

  /** Deletes handled reminders older than the retention period. */
  cleanup(): number {
    return this.sqlite
      .prepare('DELETE FROM reminder_queue WHERE sent_at IS NOT NULL AND sent_at < ?')
      .run(this.deps.now() - HISTORY_RETENTION_MS).changes;
  }
}
