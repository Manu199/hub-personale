import { Temporal } from 'temporal-polyfill';
import type { z } from 'zod';
import {
  APP_TIMEZONE,
  type CalendarEvent,
  type EditScope,
  type EventDetail,
  type EventOccurrence,
  type eventInputSchema,
  type eventUpdateSchema,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import type { ChangeBus } from '../../lib/change-bus';
import { AppError } from '../../lib/errors';
import { uuidv7 } from '../../lib/ids';
import type { CalendarService } from './calendars';
import {
  addDays,
  baseOccurrence,
  daysBetween,
  expandSeries,
  localDateIn,
  normalizeRule,
  recurrenceIdStart,
  remapExceptions,
  ruleCount,
  seriesSpan,
  timingBounds,
  truncateBefore,
  wallTimeMs,
  withCount,
  type OverrideTiming,
  type Series,
  type Timing,
} from './recurrence';

export const EVENT_TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

type EventInputData = z.output<typeof eventInputSchema>;
type EventUpdateData = z.output<typeof eventUpdateSchema>;

export interface EventRow {
  id: number;
  uid: string;
  calendar_id: number;
  title: string;
  description: string;
  location: string;
  all_day: number;
  start_at: number | null;
  end_at: number | null;
  start_date: string | null;
  end_date: string | null;
  time_zone: string;
  rrule: string | null;
  exdates: string;
  reminders: string;
  sequence: number;
  span_start: number;
  span_end: number | null;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

export interface OverrideRow {
  id: number;
  event_id: number;
  recurrence_id: string;
  title: string | null;
  description: string | null;
  location: string | null;
  all_day: number;
  start_at: number | null;
  end_at: number | null;
  start_date: string | null;
  end_date: string | null;
  reminders: string | null;
}

/** An occurrence with everything the calendar, the reminders and the feed need. */
export interface ResolvedOccurrence {
  row: EventRow;
  recurrenceId: string | null;
  timing: Timing;
  title: string;
  description: string;
  location: string;
  reminders: number[];
  overridden: boolean;
}

function rowTiming(row: {
  all_day: number;
  start_at: number | null;
  end_at: number | null;
  start_date: string | null;
  end_date: string | null;
}): Timing {
  return row.all_day === 1
    ? { allDay: true, startDate: row.start_date ?? '', endDate: row.end_date ?? '' }
    : { allDay: false, startAt: row.start_at ?? 0, endAt: row.end_at ?? 0 };
}

export function rowSeries(row: EventRow): Series {
  return {
    timing: rowTiming(row),
    timeZone: row.time_zone,
    rrule: row.rrule,
    exdates: JSON.parse(row.exdates) as string[],
  };
}

function overrideTiming(row: OverrideRow): OverrideTiming {
  return { recurrenceId: row.recurrence_id, timing: rowTiming(row) };
}

function inputTiming(input: { allDay: boolean; start: string; end: string }): Timing {
  return input.allDay
    ? { allDay: true, startDate: input.start, endDate: input.end }
    : { allDay: false, startAt: Date.parse(input.start), endAt: Date.parse(input.end) };
}

function timingColumns(timing: Timing) {
  return timing.allDay
    ? {
        all_day: 1,
        start_at: null,
        end_at: null,
        start_date: timing.startDate,
        end_date: timing.endDate,
      }
    : {
        all_day: 0,
        start_at: timing.startAt,
        end_at: timing.endAt,
        start_date: null,
        end_date: null,
      };
}

export function timingStrings(timing: Timing): { allDay: boolean; start: string; end: string } {
  return timing.allDay
    ? { allDay: true, start: timing.startDate, end: timing.endDate }
    : {
        allDay: false,
        start: new Date(timing.startAt).toISOString(),
        end: new Date(timing.endAt).toISOString(),
      };
}

function sameReminders(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/**
 * Applies the change between an occurrence's original timing and its edited timing to the
 * series' first occurrence: moving Wednesday's lesson to 19:00 "for all" moves every lesson.
 */
function shiftSeriesTiming(
  first: Timing,
  original: Timing,
  edited: Timing,
  timeZone: string,
): Timing {
  const dateOf = (timing: Timing) =>
    timing.allDay ? timing.startDate : localDateIn(timing.startAt, timeZone);
  const dayShift = daysBetween(dateOf(original), dateOf(edited));
  const firstDate = addDays(dateOf(first), dayShift);
  if (edited.allDay) {
    return {
      allDay: true,
      startDate: firstDate,
      endDate: addDays(firstDate, daysBetween(edited.startDate, edited.endDate)),
    };
  }
  const local = Temporal.Instant.fromEpochMilliseconds(edited.startAt).toZonedDateTimeISO(timeZone);
  const startAt = wallTimeMs(firstDate, local.hour, local.minute, timeZone);
  return { allDay: false, startAt, endAt: startAt + (edited.endAt - edited.startAt) };
}

/**
 * Events and recurring series. Recurrence maths lives in ./recurrence; this class owns storage,
 * edit scopes ("this", "this and the following", "all") and the trash.
 */
export class EventService {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly calendars: CalendarService,
    private readonly bus: ChangeBus,
    private readonly now: () => number,
  ) {}

  private get sqlite() {
    return this.database.sqlite;
  }

  // --- Reading ------------------------------------------------------------------------------

  findRow(uid: string): EventRow | undefined {
    return this.sqlite.prepare('SELECT * FROM events WHERE uid = ?').get(uid) as
      EventRow | undefined;
  }

  private requireRow(uid: string, { includeTrash = false } = {}): EventRow {
    const row = this.findRow(uid);
    if (!row || (row.deleted_at !== null && !includeTrash)) {
      throw new AppError(404, 'NOT_FOUND', 'Evento non trovato.');
    }
    return row;
  }

  overridesOf(eventId: number): OverrideRow[] {
    return this.sqlite
      .prepare('SELECT * FROM event_overrides WHERE event_id = ? ORDER BY recurrence_id')
      .all(eventId) as OverrideRow[];
  }

  toEvent(row: EventRow): CalendarEvent {
    const exceptions =
      (JSON.parse(row.exdates) as string[]).length +
      (
        this.sqlite
          .prepare('SELECT count(*) AS n FROM event_overrides WHERE event_id = ?')
          .get(row.id) as { n: number }
      ).n;
    return {
      uid: row.uid,
      calendarId: row.calendar_id,
      title: row.title,
      description: row.description,
      location: row.location,
      ...timingStrings(rowTiming(row)),
      timeZone: row.time_zone,
      rrule: row.rrule,
      reminders: JSON.parse(row.reminders) as number[],
      sequence: row.sequence,
      exceptionCount: exceptions,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
      deletedAt: row.deleted_at === null ? null : new Date(row.deleted_at).toISOString(),
    };
  }

  toOccurrence(occurrence: ResolvedOccurrence): EventOccurrence {
    return {
      key: `${occurrence.row.uid}|${occurrence.recurrenceId ?? ''}`,
      uid: occurrence.row.uid,
      recurrenceId: occurrence.recurrenceId,
      calendarId: occurrence.row.calendar_id,
      title: occurrence.title,
      description: occurrence.description,
      location: occurrence.location,
      ...timingStrings(occurrence.timing),
      reminders: occurrence.reminders,
      recurring: occurrence.row.rrule !== null,
      overridden: occurrence.overridden,
      sequence: occurrence.row.sequence,
    };
  }

  private resolve(
    row: EventRow,
    overrides: OverrideRow[],
    window: { start: number; end: number },
  ): ResolvedOccurrence[] {
    const reminders = JSON.parse(row.reminders) as number[];
    return expandSeries(rowSeries(row), overrides.map(overrideTiming), window).map((occurrence) => {
      const override =
        occurrence.overrideIndex === null ? undefined : overrides[occurrence.overrideIndex];
      return {
        row,
        recurrenceId: occurrence.recurrenceId,
        timing: occurrence.timing,
        title: override?.title ?? row.title,
        description: override?.description ?? row.description,
        location: override?.location ?? row.location,
        reminders: override?.reminders ? (JSON.parse(override.reminders) as number[]) : reminders,
        overridden: override !== undefined,
      };
    });
  }

  /** Every occurrence overlapping [start, end) (ms), sorted by start. */
  occurrencesBetween(
    start: number,
    end: number,
    calendarIds?: readonly number[],
  ): ResolvedOccurrence[] {
    const rows = this.sqlite
      .prepare(
        `SELECT * FROM events WHERE deleted_at IS NULL AND span_start < ? AND (span_end IS NULL OR span_end > ?)`,
      )
      .all(end, start) as EventRow[];
    const result: ResolvedOccurrence[] = [];
    for (const row of rows) {
      if (calendarIds && !calendarIds.includes(row.calendar_id)) continue;
      const overrides = row.rrule === null ? [] : this.overridesOf(row.id);
      result.push(...this.resolve(row, overrides, { start, end }));
    }
    return result.sort(
      (a, b) =>
        timingBounds(a.timing, a.row.time_zone).start -
        timingBounds(b.timing, b.row.time_zone).start,
    );
  }

  /** Occurrences for the calendar view: local dates, `to` exclusive. */
  occurrences(from: string, to: string): EventOccurrence[] {
    const start = Temporal.PlainDate.from(from).toZonedDateTime({
      timeZone: APP_TIMEZONE,
    }).epochMilliseconds;
    const end = Temporal.PlainDate.from(to).toZonedDateTime({
      timeZone: APP_TIMEZONE,
    }).epochMilliseconds;
    return this.occurrencesBetween(start, end).map((occurrence) => this.toOccurrence(occurrence));
  }

  /**
   * One occurrence of a series (with its own edits), or null if it does not exist. A
   * non-recurring event has exactly one occurrence, whatever the recurrence id.
   */
  occurrence(row: EventRow, recurrenceId: string): ResolvedOccurrence | null {
    const reminders = JSON.parse(row.reminders) as number[];
    if (row.rrule === null) {
      return {
        row,
        recurrenceId: null,
        timing: rowTiming(row),
        title: row.title,
        description: row.description,
        location: row.location,
        reminders,
        overridden: false,
      };
    }
    const series = rowSeries(row);
    if (series.exdates.includes(recurrenceId)) return null;
    const override = this.overridesOf(row.id).find((item) => item.recurrence_id === recurrenceId);
    const timing = override ? rowTiming(override) : baseOccurrence(series, recurrenceId);
    if (!timing) return null;
    return {
      row,
      recurrenceId,
      timing,
      title: override?.title ?? row.title,
      description: override?.description ?? row.description,
      location: override?.location ?? row.location,
      reminders: override?.reminders ? (JSON.parse(override.reminders) as number[]) : reminders,
      overridden: override !== undefined,
    };
  }

  detail(uid: string, recurrenceId?: string): EventDetail {
    const row = this.requireRow(uid);
    let occurrence: EventOccurrence | null = null;
    if (recurrenceId !== undefined && row.rrule !== null) {
      const resolved = this.occurrence(row, recurrenceId);
      if (!resolved) throw new AppError(404, 'NOT_FOUND', 'Questa occorrenza non esiste più.');
      occurrence = this.toOccurrence(resolved);
    }
    return { event: this.toEvent(row), occurrence };
  }

  // --- Writing ------------------------------------------------------------------------------

  private prepareSeries(
    timing: Timing,
    rrule: string | null,
    timeZone: string,
  ): { timing: Timing; rrule: string | null } {
    if (rrule === null) return { timing, rrule: null };
    const normalized = normalizeRule(rrule, timing, timeZone);
    return { timing: normalized.first, rrule: normalized.rrule };
  }

  private span(series: Series, eventId?: number) {
    const overrides = eventId === undefined ? [] : this.overridesOf(eventId).map(overrideTiming);
    return seriesSpan(series, overrides);
  }

  /** `exdates`: occurrences left out from the start (the school timetable's days off). */
  create(
    input: EventInputData,
    uid = uuidv7(this.now()),
    exdates: readonly string[] = [],
  ): EventDetail {
    this.calendars.get(input.calendarId);
    const timeZone = APP_TIMEZONE;
    const { timing, rrule } = this.prepareSeries(inputTiming(input), input.rrule, timeZone);
    const excluded = rrule === null ? [] : [...new Set(exdates)].sort();
    const span = this.span({ timing, timeZone, rrule, exdates: excluded });
    const now = this.now();
    const columns = timingColumns(timing);
    this.sqlite
      .prepare(
        `INSERT INTO events (uid, calendar_id, title, description, location, all_day, start_at, end_at, start_date, end_date,
           time_zone, rrule, exdates, reminders, sequence, span_start, span_end, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      )
      .run(
        uid,
        input.calendarId,
        input.title,
        input.description,
        input.location,
        columns.all_day,
        columns.start_at,
        columns.end_at,
        columns.start_date,
        columns.end_date,
        timeZone,
        rrule,
        JSON.stringify(excluded),
        JSON.stringify(input.reminders),
        span.start,
        span.end,
        now,
        now,
      );
    this.bus.emit({ type: 'event', uid });
    return this.detail(uid);
  }

  update(uid: string, input: EventUpdateData): EventDetail {
    const row = this.requireRow(uid);
    if (input.expectedSequence !== undefined && input.expectedSequence !== row.sequence) {
      throw new AppError(
        409,
        'CONFLICT',
        'L’evento è stato modificato nel frattempo: ricarica e riprova.',
      );
    }
    this.calendars.get(input.calendarId);
    const scope: EditScope = row.rrule === null ? 'all' : input.scope;
    if (
      scope !== 'all' &&
      (input.recurrenceId === null || !this.occurrence(row, input.recurrenceId))
    ) {
      throw new AppError(404, 'NOT_FOUND', 'Questa occorrenza non esiste più.');
    }
    const result = this.sqlite.transaction(() => {
      if (scope === 'this') return this.updateOne(row, input.recurrenceId ?? '', input);
      if (scope === 'following') {
        const split = this.splitAt(row, input.recurrenceId ?? '', input);
        if (split) return split;
      }
      return this.updateAll(row, input);
    })();
    this.bus.emit({ type: 'event', uid });
    if (result !== uid) this.bus.emit({ type: 'event', uid: result });
    return this.detail(result);
  }

  /** "Only this occurrence": stores an override (fields equal to the series' are inherited). */
  private updateOne(row: EventRow, recurrenceId: string, input: EventUpdateData): string {
    const series = rowSeries(row);
    const base = baseOccurrence(series, recurrenceId);
    if (!base) throw new AppError(404, 'NOT_FOUND', 'Questa occorrenza non esiste più.');
    const timing = inputTiming(input);
    const seriesReminders = JSON.parse(row.reminders) as number[];
    const fields = {
      title: input.title === row.title ? null : input.title,
      description: input.description === row.description ? null : input.description,
      location: input.location === row.location ? null : input.location,
      reminders: sameReminders(input.reminders, seriesReminders)
        ? null
        : JSON.stringify(input.reminders),
    };
    const now = this.now();
    const columns = timingColumns(timing);
    const unchanged =
      Object.values(fields).every((value) => value === null) &&
      JSON.stringify(timingStrings(base)) === JSON.stringify(timingStrings(timing));
    if (unchanged) {
      this.sqlite
        .prepare('DELETE FROM event_overrides WHERE event_id = ? AND recurrence_id = ?')
        .run(row.id, recurrenceId);
    } else {
      this.sqlite
        .prepare(
          `INSERT INTO event_overrides (event_id, recurrence_id, title, description, location, all_day, start_at, end_at,
             start_date, end_date, reminders, created_at, updated_at)
           VALUES (@eventId, @recurrenceId, @title, @description, @location, @all_day, @start_at, @end_at,
             @start_date, @end_date, @reminders, @now, @now)
           ON CONFLICT (event_id, recurrence_id) DO UPDATE SET title = @title, description = @description,
             location = @location, all_day = @all_day, start_at = @start_at, end_at = @end_at,
             start_date = @start_date, end_date = @end_date, reminders = @reminders, updated_at = @now`,
        )
        .run({ eventId: row.id, recurrenceId, ...fields, ...columns, now });
    }
    // The calendar is a property of the whole series.
    const span = this.span(series, row.id);
    this.sqlite
      .prepare(
        'UPDATE events SET calendar_id = ?, sequence = sequence + 1, span_start = ?, span_end = ?, updated_at = ? WHERE id = ?',
      )
      .run(input.calendarId, span.start, span.end, now, row.id);
    return row.uid;
  }

  /** "All occurrences": rewrites the series and carries its exceptions over. */
  private updateAll(row: EventRow, input: EventUpdateData): string {
    const before = rowSeries(row);
    let timing = inputTiming(input);
    // Edited from an occurrence: apply the same change to the series' first occurrence. (A
    // series turned into a single event stays where the user put it.)
    if (row.rrule !== null && input.rrule !== null && input.recurrenceId !== null) {
      const original = this.occurrence(row, input.recurrenceId)?.timing;
      if (original) timing = shiftSeriesTiming(before.timing, original, timing, row.time_zone);
    }
    const prepared = this.prepareSeries(timing, input.rrule, row.time_zone);
    const after: Series = {
      timing: prepared.timing,
      timeZone: row.time_zone,
      rrule: prepared.rrule,
      exdates: [],
    };
    const overrides = this.overridesOf(row.id);
    const remapped = remapExceptions(before, after, overrides.map(overrideTiming));
    after.exdates = remapped.exdates;

    this.rewriteOverrides(row.id, overrides, remapped.overrides);
    this.writeSeries(row.id, input, after);
    return row.uid;
  }

  /**
   * Rewrites a whole series from outside the event form (the school timetable). Exceptions the
   * user made stay, moved with the series; the excluded days `drop` are forgotten and `add` are
   * left out. False when the event no longer exists or is in the trash.
   */
  replaceSeries(
    uid: string,
    input: EventInputData,
    exclusions: { drop: readonly string[]; add: readonly string[] },
  ): boolean {
    const row = this.findRow(uid);
    if (row?.deleted_at !== null) return false;
    this.calendars.get(input.calendarId);
    const current = rowSeries(row);
    const before: Series = {
      ...current,
      exdates: current.exdates.filter((id) => !exclusions.drop.includes(id)),
    };
    const prepared = this.prepareSeries(inputTiming(input), input.rrule, row.time_zone);
    const after: Series = {
      timing: prepared.timing,
      timeZone: row.time_zone,
      rrule: prepared.rrule,
      exdates: [],
    };
    const overrides = this.overridesOf(row.id);
    const remapped = remapExceptions(before, after, overrides.map(overrideTiming));
    after.exdates =
      after.rrule === null ? [] : [...new Set([...remapped.exdates, ...exclusions.add])].sort();
    this.sqlite.transaction(() => {
      this.rewriteOverrides(row.id, overrides, remapped.overrides);
      this.writeSeries(row.id, input, after);
    })();
    this.bus.emit({ type: 'event', uid });
    return true;
  }

  /** "This and the following": ends the old series before the occurrence, starts a new one. */
  private splitAt(row: EventRow, recurrenceId: string, input: EventUpdateData): string | null {
    const before = rowSeries(row);
    const truncated = truncateBefore(before, recurrenceId);
    if (!truncated) return null; // first occurrence: same as editing all of them
    const splitAt = recurrenceIdStart(recurrenceId, before) ?? 0;
    const overrides = this.overridesOf(row.id);
    const isTail = (id: string) => (recurrenceIdStart(id, before) ?? 0) >= splitAt;

    // New series from the edited occurrence. An unchanged COUNT keeps the total the same.
    let rrule = input.rrule;
    const count = row.rrule === null ? null : ruleCount(row.rrule);
    if (rrule !== null && rrule === row.rrule && count !== null) {
      rrule = withCount(rrule, Math.max(1, count - truncated.before));
    }
    // The new series starts where the user put the edited occurrence.
    const prepared = this.prepareSeries(inputTiming(input), rrule, row.time_zone);
    const tailBefore: Series = { ...before, exdates: before.exdates.filter(isTail) };
    const after: Series = {
      timing: prepared.timing,
      timeZone: row.time_zone,
      rrule: prepared.rrule,
      exdates: [],
    };
    const tailOverrides = overrides.filter((item) => isTail(item.recurrence_id));
    const remapped = remapExceptions(tailBefore, after, tailOverrides.map(overrideTiming));
    after.exdates = remapped.exdates;

    // Old series: shortened, keeps only the exceptions before the split.
    const head: Series = {
      ...before,
      rrule: truncated.rrule,
      exdates: before.exdates.filter((id) => !isTail(id)),
    };
    const now = this.now();
    for (const override of tailOverrides)
      this.sqlite.prepare('DELETE FROM event_overrides WHERE id = ?').run(override.id);
    const headSpan = this.span(head, row.id);
    this.sqlite
      .prepare(
        'UPDATE events SET rrule = ?, exdates = ?, sequence = sequence + 1, span_start = ?, span_end = ?, updated_at = ? WHERE id = ?',
      )
      .run(head.rrule, JSON.stringify(head.exdates), headSpan.start, headSpan.end, now, row.id);

    const uid = uuidv7(now);
    const columns = timingColumns(after.timing);
    const result = this.sqlite
      .prepare(
        `INSERT INTO events (uid, calendar_id, title, description, location, all_day, start_at, end_at, start_date, end_date,
           time_zone, rrule, exdates, reminders, sequence, span_start, span_end, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, NULL, ?, ?)`,
      )
      .run(
        uid,
        input.calendarId,
        input.title,
        input.description,
        input.location,
        columns.all_day,
        columns.start_at,
        columns.end_at,
        columns.start_date,
        columns.end_date,
        row.time_zone,
        after.rrule,
        JSON.stringify(after.exdates),
        JSON.stringify(input.reminders),
        now,
        now,
      );
    const newId = Number(result.lastInsertRowid);
    this.rewriteOverrides(newId, tailOverrides, remapped.overrides);
    const span = this.span(after, newId);
    this.sqlite
      .prepare('UPDATE events SET span_start = ?, span_end = ? WHERE id = ?')
      .run(span.start, span.end, newId);
    return uid;
  }

  /** Replaces a series' overrides with remapped ones (others are dropped). */
  private rewriteOverrides(
    eventId: number,
    previous: OverrideRow[],
    remapped: { from: string; to: string; timing: Timing }[],
  ): void {
    this.sqlite.prepare('DELETE FROM event_overrides WHERE event_id = ?').run(eventId);
    const insert = this.sqlite.prepare(
      `INSERT INTO event_overrides (event_id, recurrence_id, title, description, location, all_day, start_at, end_at,
         start_date, end_date, reminders, created_at, updated_at)
       VALUES (@eventId, @recurrenceId, @title, @description, @location, @all_day, @start_at, @end_at,
         @start_date, @end_date, @reminders, @now, @now)`,
    );
    const now = this.now();
    for (const item of remapped) {
      const source = previous.find((override) => override.recurrence_id === item.from);
      if (!source) continue;
      insert.run({
        eventId,
        recurrenceId: item.to,
        title: source.title,
        description: source.description,
        location: source.location,
        reminders: source.reminders,
        ...timingColumns(item.timing),
        now,
      });
    }
  }

  private writeSeries(
    eventId: number,
    input: Pick<EventInputData, 'calendarId' | 'title' | 'description' | 'location' | 'reminders'>,
    series: Series,
  ): void {
    const span = this.span(series, eventId);
    const columns = timingColumns(series.timing);
    this.sqlite
      .prepare(
        `UPDATE events SET calendar_id = @calendarId, title = @title, description = @description, location = @location,
           all_day = @all_day, start_at = @start_at, end_at = @end_at, start_date = @start_date, end_date = @end_date,
           rrule = @rrule, exdates = @exdates, reminders = @reminders, sequence = sequence + 1,
           span_start = @spanStart, span_end = @spanEnd, updated_at = @now
         WHERE id = @eventId`,
      )
      .run({
        eventId,
        calendarId: input.calendarId,
        title: input.title,
        description: input.description,
        location: input.location,
        ...columns,
        rrule: series.rrule,
        exdates: JSON.stringify(series.exdates),
        reminders: JSON.stringify(input.reminders),
        spanStart: span.start,
        spanEnd: span.end,
        now: this.now(),
      });
  }

  // --- Deleting -----------------------------------------------------------------------------

  /** Deletes the series (to the trash), one occurrence, or one and the following. */
  delete(uid: string, scope: EditScope, recurrenceId?: string): void {
    const row = this.requireRow(uid);
    const now = this.now();
    if (row.rrule === null || scope === 'all' || recurrenceId === undefined) {
      this.sqlite
        .prepare('UPDATE events SET deleted_at = ?, updated_at = ? WHERE id = ?')
        .run(now, now, row.id);
      this.bus.emit({ type: 'event', uid });
      return;
    }
    if (!this.occurrence(row, recurrenceId)) {
      throw new AppError(404, 'NOT_FOUND', 'Questa occorrenza non esiste più.');
    }
    const series = rowSeries(row);
    this.sqlite.transaction(() => {
      if (scope === 'this') {
        this.sqlite
          .prepare('DELETE FROM event_overrides WHERE event_id = ? AND recurrence_id = ?')
          .run(row.id, recurrenceId);
        const exdates = [...new Set([...series.exdates, recurrenceId])].sort();
        const span = this.span({ ...series, exdates }, row.id);
        this.sqlite
          .prepare(
            'UPDATE events SET exdates = ?, sequence = sequence + 1, span_start = ?, span_end = ?, updated_at = ? WHERE id = ?',
          )
          .run(JSON.stringify(exdates), span.start, span.end, now, row.id);
        return;
      }
      const truncated = truncateBefore(series, recurrenceId);
      if (!truncated) {
        this.sqlite
          .prepare('UPDATE events SET deleted_at = ?, updated_at = ? WHERE id = ?')
          .run(now, now, row.id);
        return;
      }
      const splitAt = recurrenceIdStart(recurrenceId, series) ?? 0;
      const isTail = (id: string) => (recurrenceIdStart(id, series) ?? 0) >= splitAt;
      for (const override of this.overridesOf(row.id)) {
        if (isTail(override.recurrence_id))
          this.sqlite.prepare('DELETE FROM event_overrides WHERE id = ?').run(override.id);
      }
      const head: Series = {
        ...series,
        rrule: truncated.rrule,
        exdates: series.exdates.filter((id) => !isTail(id)),
      };
      const span = this.span(head, row.id);
      this.sqlite
        .prepare(
          'UPDATE events SET rrule = ?, exdates = ?, sequence = sequence + 1, span_start = ?, span_end = ?, updated_at = ? WHERE id = ?',
        )
        .run(head.rrule, JSON.stringify(head.exdates), span.start, span.end, now, row.id);
    })();
    this.bus.emit({ type: 'event', uid });
  }

  trash(): CalendarEvent[] {
    const rows = this.sqlite
      .prepare('SELECT * FROM events WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC')
      .all() as EventRow[];
    return rows.map((row) => this.toEvent(row));
  }

  restore(uid: string): void {
    const row = this.requireRow(uid, { includeTrash: true });
    if (row.deleted_at === null) return;
    this.calendars.get(row.calendar_id);
    this.sqlite
      .prepare(
        'UPDATE events SET deleted_at = NULL, sequence = sequence + 1, updated_at = ? WHERE id = ?',
      )
      .run(this.now(), row.id);
    this.bus.emit({ type: 'event', uid });
  }

  /** Deletes for good an event that is in the trash. */
  purge(uid: string): void {
    const row = this.requireRow(uid, { includeTrash: true });
    if (row.deleted_at === null) {
      throw new AppError(409, 'CONFLICT', 'Sposta prima l’evento nel cestino.');
    }
    this.sqlite.prepare('DELETE FROM events WHERE id = ?').run(row.id);
    this.bus.emit({ type: 'event', uid });
  }

  emptyTrash(): number {
    const rows = this.sqlite
      .prepare('SELECT uid FROM events WHERE deleted_at IS NOT NULL')
      .all() as { uid: string }[];
    this.sqlite.prepare('DELETE FROM events WHERE deleted_at IS NOT NULL').run();
    for (const row of rows) this.bus.emit({ type: 'event', uid: row.uid });
    return rows.length;
  }

  purgeExpiredTrash(): number {
    return this.sqlite
      .prepare('DELETE FROM events WHERE deleted_at IS NOT NULL AND deleted_at < ?')
      .run(this.now() - EVENT_TRASH_RETENTION_MS).changes;
  }

  /** Every series that is not in the trash (for the .ics feed). */
  activeRows(calendarIds?: readonly number[] | null): EventRow[] {
    const rows = this.sqlite
      .prepare('SELECT * FROM events WHERE deleted_at IS NULL ORDER BY span_start')
      .all() as EventRow[];
    return calendarIds ? rows.filter((row) => calendarIds.includes(row.calendar_id)) : rows;
  }
}
