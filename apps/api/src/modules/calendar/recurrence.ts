import { RRuleTemporal } from 'rrule-temporal';
import { Temporal } from 'temporal-polyfill';
import { RECURRENCE_FREQUENCIES, rruleParts } from '@qg/shared';
import { AppError } from '../../lib/errors';

/**
 * The single place where recurring events are expanded. The calendar, the reminders, the .ics
 * feed and (later) the Home all go through here, so they can never disagree.
 *
 * Model (as in iCalendar): a series has a first occurrence (DTSTART + duration), an RRULE, the
 * recurrence ids of deleted occurrences (EXDATE) and occurrences edited on their own
 * (RECURRENCE-ID overrides). Recurrence ids are the original start of an occurrence: the UTC ISO
 * instant for timed events, the date for all-day ones. Rules are evaluated in the event's time
 * zone, so a lesson at 18:00 stays at 18:00 across the summer/winter time changes.
 */

export type Timing =
  | { allDay: true; startDate: string; endDate: string }
  | { allDay: false; startAt: number; endAt: number };

export interface Series {
  timing: Timing;
  timeZone: string;
  rrule: string | null;
  exdates: readonly string[];
}

export interface OverrideTiming {
  recurrenceId: string;
  timing: Timing;
}

export interface Occurrence {
  /** Original start (null for a non-recurring event). */
  recurrenceId: string | null;
  timing: Timing;
  /** Index into the overrides passed in, when this occurrence was edited on its own. */
  overrideIndex: number | null;
}

/** Upper bounds that keep a pathological rule from eating the server. */
export const COUNT_MAX = 5000;
export const INTERVAL_MAX = 999;
const OCCURRENCES_PER_QUERY_MAX = 5000;

// --- Time helpers ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;

export function startOfDayMs(date: string, timeZone: string): number {
  return Temporal.PlainDate.from(date).toZonedDateTime({ timeZone }).epochMilliseconds;
}

export function addDays(date: string, days: number): string {
  return Temporal.PlainDate.from(date).add({ days }).toString();
}

export function daysBetween(from: string, to: string): number {
  return Temporal.PlainDate.from(from).until(Temporal.PlainDate.from(to)).days;
}

export function localDateIn(ms: number, timeZone: string): string {
  return Temporal.Instant.fromEpochMilliseconds(ms)
    .toZonedDateTimeISO(timeZone)
    .toPlainDate()
    .toString();
}

/** The instant at which the wall clock shows `date` `hour:minute` in the zone. */
export function wallTimeMs(date: string, hour: number, minute: number, timeZone: string): number {
  return Temporal.PlainDate.from(date).toZonedDateTime({
    timeZone,
    plainTime: new Temporal.PlainTime(hour, minute),
  }).epochMilliseconds;
}

/** Instant bounds of a timing, in ms (all-day: midnight to midnight in the zone). */
export function timingBounds(timing: Timing, timeZone: string): { start: number; end: number } {
  if (!timing.allDay) return { start: timing.startAt, end: timing.endAt };
  return {
    start: startOfDayMs(timing.startDate, timeZone),
    end: startOfDayMs(timing.endDate, timeZone),
  };
}

export function recurrenceIdOf(timing: Timing): string {
  return timing.allDay ? timing.startDate : new Date(timing.startAt).toISOString();
}

function overlaps(bounds: { start: number; end: number }, window: { start: number; end: number }) {
  if (bounds.start >= window.end) return false;
  // A zero-length event belongs to the window that contains its instant.
  return bounds.end > window.start || (bounds.end === bounds.start && bounds.start >= window.start);
}

function sameTiming(a: Timing, b: Timing): boolean {
  if (a.allDay && b.allDay) return a.startDate === b.startDate && a.endDate === b.endDate;
  if (!a.allDay && !b.allDay) return a.startAt === b.startAt && a.endAt === b.endAt;
  return false;
}

// --- Rules ----------------------------------------------------------------------------------

function dtstartOf(series: Pick<Series, 'timing' | 'timeZone'>): Temporal.ZonedDateTime {
  const { timing, timeZone } = series;
  return timing.allDay
    ? Temporal.PlainDate.from(timing.startDate).toZonedDateTime({ timeZone })
    : Temporal.Instant.fromEpochMilliseconds(timing.startAt).toZonedDateTimeISO(timeZone);
}

function buildRule(series: Series): RRuleTemporal {
  if (series.rrule === null) throw new Error('not a recurring series');
  return new RRuleTemporal({
    rruleString: `RRULE:${series.rrule}`,
    dtstart: dtstartOf(series),
    tzid: series.timeZone,
    allDay: series.timing.allDay,
    temporal: Temporal,
  });
}

/** The occurrence of a series that starts at `start` (a zoned instant produced by the rule). */
function occurrenceTiming(series: Series, start: Temporal.ZonedDateTime): Timing {
  const { timing } = series;
  if (timing.allDay) {
    const startDate = start.toPlainDate().toString();
    return {
      allDay: true,
      startDate,
      endDate: addDays(startDate, daysBetween(timing.startDate, timing.endDate)),
    };
  }
  const startAt = start.epochMilliseconds;
  return { allDay: false, startAt, endAt: startAt + (timing.endAt - timing.startAt) };
}

function durationMs(series: Series): number {
  const bounds = timingBounds(series.timing, series.timeZone);
  // All-day spans can be an hour longer or shorter across a DST change: pad by a day.
  return bounds.end - bounds.start + (series.timing.allDay ? DAY_MS : 0);
}

/**
 * All occurrences of a series overlapping [window.start, window.end), with deletions removed and
 * edited occurrences replaced by their own timing (also when an edit moved one into the window).
 */
export function expandSeries(
  series: Series,
  overrides: readonly OverrideTiming[],
  window: { start: number; end: number },
): Occurrence[] {
  if (series.rrule === null) {
    const bounds = timingBounds(series.timing, series.timeZone);
    return overlaps(bounds, window)
      ? [{ recurrenceId: null, timing: series.timing, overrideIndex: null }]
      : [];
  }
  const excluded = new Set(series.exdates);
  const overridden = new Map(overrides.map((item, index) => [item.recurrenceId, index]));
  const rule = buildRule(series);
  const result: Occurrence[] = [];

  const starts = rule.between(
    new Date(window.start - durationMs(series)),
    new Date(window.end),
    true,
  );
  for (const start of starts.slice(0, OCCURRENCES_PER_QUERY_MAX)) {
    const timing = occurrenceTiming(series, start);
    const recurrenceId = recurrenceIdOf(timing);
    if (excluded.has(recurrenceId) || overridden.has(recurrenceId)) continue;
    if (overlaps(timingBounds(timing, series.timeZone), window)) {
      result.push({ recurrenceId, timing, overrideIndex: null });
    }
  }
  overrides.forEach((override, index) => {
    if (excluded.has(override.recurrenceId)) return;
    if (overlaps(timingBounds(override.timing, series.timeZone), window)) {
      result.push({
        recurrenceId: override.recurrenceId,
        timing: override.timing,
        overrideIndex: index,
      });
    }
  });
  return result.sort(
    (a, b) =>
      timingBounds(a.timing, series.timeZone).start - timingBounds(b.timing, series.timeZone).start,
  );
}

/** True when the series (ignoring deletions) has an occurrence with this recurrence id. */
export function hasOccurrence(series: Series, recurrenceId: string): boolean {
  if (series.rrule === null) return false;
  const start = recurrenceIdStart(recurrenceId, series);
  if (start === null) return false;
  const rule = buildRule(series);
  return rule
    .between(new Date(start - 1), new Date(start + 1), true)
    .some((zoned) => recurrenceIdOf(occurrenceTiming(series, zoned)) === recurrenceId);
}

/** The instant a recurrence id refers to, if it has the right shape for the series. */
export function recurrenceIdStart(
  recurrenceId: string,
  series: Pick<Series, 'timing' | 'timeZone'>,
): number | null {
  if (series.timing.allDay) {
    return /^\d{4}-\d{2}-\d{2}$/.test(recurrenceId)
      ? startOfDayMs(recurrenceId, series.timeZone)
      : null;
  }
  const ms = Date.parse(recurrenceId);
  return Number.isNaN(ms) || new Date(ms).toISOString() !== recurrenceId ? null : ms;
}

/** The occurrence's timing as the series alone would place it (no override). */
export function baseOccurrence(series: Series, recurrenceId: string): Timing | null {
  if (!hasOccurrence(series, recurrenceId)) return null;
  const start = recurrenceIdStart(recurrenceId, series);
  if (start === null) return null;
  return occurrenceTiming(
    series,
    Temporal.Instant.fromEpochMilliseconds(start).toZonedDateTimeISO(series.timeZone),
  );
}

/**
 * First and last instant covered by any occurrence (lastEnd null = endless). Stored on the row so
 * range queries can skip series that cannot overlap.
 */
export function seriesSpan(
  series: Series,
  overrides: readonly OverrideTiming[],
): { start: number; end: number | null } {
  const first = timingBounds(series.timing, series.timeZone);
  let start = first.start;
  let end: number | null = first.end;
  if (series.rrule !== null) {
    const parts = rruleParts(series.rrule);
    const until = parts?.get('UNTIL');
    const count = parts?.get('COUNT');
    if (until !== undefined) {
      end = untilInstant(until, series.timeZone) + durationMs(series);
    } else if (count !== undefined) {
      const all = buildRule(series).all();
      const last = all.at(-1);
      end = last ? timingBounds(occurrenceTiming(series, last), series.timeZone).end : first.end;
    } else {
      end = null;
    }
  }
  for (const override of overrides) {
    const bounds = timingBounds(override.timing, series.timeZone);
    start = Math.min(start, bounds.start);
    if (end !== null) end = Math.max(end, bounds.end);
  }
  return { start, end };
}

function untilInstant(until: string, timeZone: string): number {
  const date = /^(\d{4})(\d{2})(\d{2})$/.exec(until);
  // A date means "through that day": the instant the next day starts.
  if (date) return startOfDayMs(addDays(`${date[1]}-${date[2]}-${date[3]}`, 1), timeZone);
  const utc = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(until);
  if (utc) {
    return Date.UTC(
      Number(utc[1]),
      Number(utc[2]) - 1,
      Number(utc[3]),
      Number(utc[4]),
      Number(utc[5]),
      Number(utc[6]),
    );
  }
  throw new AppError(400, 'VALIDATION_FAILED', 'Data di fine della ricorrenza non valida.');
}

function formatUtcStamp(ms: number): string {
  return new Date(ms)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

const PART_ORDER = [
  'FREQ',
  'INTERVAL',
  'BYMONTH',
  'BYWEEKNO',
  'BYYEARDAY',
  'BYMONTHDAY',
  'BYDAY',
  'BYSETPOS',
  'WKST',
  'UNTIL',
  'COUNT',
];

/**
 * Validates a rule from a client and writes it in canonical form: UNTIL as a date for all-day
 * events and as a UTC instant (end of that day in the event's zone) for timed ones, as RFC 5545
 * requires. Returns the first occurrence too: a series always starts on one of its occurrences.
 */
export function normalizeRule(
  rrule: string,
  timing: Timing,
  timeZone: string,
): { rrule: string; first: Timing } {
  const invalid = () => new AppError(400, 'VALIDATION_FAILED', 'Regola di ricorrenza non valida.');
  const parts = rruleParts(rrule);
  if (!parts) throw invalid();
  for (const key of parts.keys()) if (!PART_ORDER.includes(key)) throw invalid();
  const freq = parts.get('FREQ');
  if (!freq || !(RECURRENCE_FREQUENCIES as readonly string[]).includes(freq)) throw invalid();
  const interval = parts.get('INTERVAL');
  if (
    interval !== undefined &&
    !(/^\d+$/.test(interval) && Number(interval) >= 1 && Number(interval) <= INTERVAL_MAX)
  ) {
    throw invalid();
  }
  const count = parts.get('COUNT');
  if (
    count !== undefined &&
    !(/^\d+$/.test(count) && Number(count) >= 1 && Number(count) <= COUNT_MAX)
  ) {
    throw new AppError(400, 'VALIDATION_FAILED', `Al massimo ${String(COUNT_MAX)} ripetizioni.`);
  }
  if (count !== undefined && parts.has('UNTIL')) throw invalid();

  const until = parts.get('UNTIL');
  if (until !== undefined) {
    if (timing.allDay) {
      parts.set(
        'UNTIL',
        /^\d{8}$/.test(until)
          ? until
          : localDateIn(untilInstant(until, timeZone), timeZone).replaceAll('-', ''),
      );
    } else if (/^\d{8}$/.test(until)) {
      // The last second of the chosen day, so an occurrence on that day is still included.
      parts.set('UNTIL', formatUtcStamp(untilInstant(until, timeZone) - 1000));
    } else if (!/^\d{8}T\d{6}Z$/.test(until)) {
      throw invalid();
    }
  }
  const canonical = PART_ORDER.filter((key) => parts.has(key))
    .map((key) => `${key}=${parts.get(key) ?? ''}`)
    .join(';');

  const series: Series = { timing, timeZone, rrule: canonical, exdates: [] };
  let firstStart: Temporal.ZonedDateTime | null;
  try {
    const rule = buildRule(series);
    firstStart = rule.next(new Date(timingBounds(timing, timeZone).start - 1), true);
  } catch {
    throw invalid();
  }
  if (firstStart === null) {
    throw new AppError(400, 'VALIDATION_FAILED', 'La ricorrenza non produce nessuna occorrenza.');
  }
  return { rrule: canonical, first: occurrenceTiming(series, firstStart) };
}

/**
 * Carries deleted and edited occurrences over to a changed series. An exception keeps its day:
 * it moves to the new time of day on the same date, and is dropped if the new rule has no
 * occurrence there. An override that had not been moved follows the series' new timing.
 */
export function remapExceptions(
  before: Series,
  after: Series,
  overrides: readonly OverrideTiming[],
): { exdates: string[]; overrides: { from: string; to: string; timing: Timing }[] } {
  if (after.rrule === null) return { exdates: [], overrides: [] };
  const remap = (recurrenceId: string): string | null => {
    const start = recurrenceIdStart(recurrenceId, before);
    if (start === null) return null;
    const date = localDateIn(start, before.timeZone);
    let target: string;
    if (after.timing.allDay) {
      target = date;
    } else {
      const firstStart = Temporal.Instant.fromEpochMilliseconds(
        after.timing.startAt,
      ).toZonedDateTimeISO(after.timeZone);
      target = new Date(
        wallTimeMs(date, firstStart.hour, firstStart.minute, after.timeZone),
      ).toISOString();
    }
    return hasOccurrence(after, target) ? target : null;
  };

  const exdates = [...new Set(before.exdates.map(remap).filter((id): id is string => id !== null))];
  const remapped: { from: string; to: string; timing: Timing }[] = [];
  for (const override of overrides) {
    const to = remap(override.recurrenceId);
    if (to === null) continue;
    const oldBase = baseOccurrence(before, override.recurrenceId);
    const moved = oldBase === null || !sameTiming(oldBase, override.timing);
    const timing = moved ? override.timing : (baseOccurrence(after, to) ?? override.timing);
    remapped.push({ from: override.recurrenceId, to, timing });
  }
  return { exdates, overrides: remapped };
}

/**
 * Splits a series at an occurrence ("this and the following"): the old series ends right before
 * it. COUNT is turned into UNTIL. Returns null when the split point is the first occurrence (the
 * whole series is affected) and how many occurrences remain before the split.
 */
export function truncateBefore(
  series: Series,
  recurrenceId: string,
): { rrule: string; before: number } | null {
  if (series.rrule === null) return null;
  const start = recurrenceIdStart(recurrenceId, series);
  if (start === null) return null;
  if (start <= timingBounds(series.timing, series.timeZone).start) return null;
  const rule = buildRule(series);
  const previous = rule.between(
    new Date(timingBounds(series.timing, series.timeZone).start - 1),
    new Date(start - 1),
    true,
  );
  if (previous.length === 0) return null;
  const parts = rruleParts(series.rrule);
  if (!parts) return null;
  parts.delete('COUNT');
  if (series.timing.allDay) {
    parts.set('UNTIL', addDays(recurrenceId, -1).replaceAll('-', ''));
  } else {
    parts.set('UNTIL', formatUtcStamp(start - 1000));
  }
  const rrule = PART_ORDER.filter((key) => parts.has(key))
    .map((key) => `${key}=${parts.get(key) ?? ''}`)
    .join(';');
  return { rrule, before: previous.length };
}

/** RRULE parts, for callers that need to read COUNT/UNTIL. */
export function ruleCount(rrule: string): number | null {
  const count = rruleParts(rrule)?.get('COUNT');
  return count === undefined ? null : Number(count);
}

export function withCount(rrule: string, count: number): string {
  const parts = rruleParts(rrule);
  if (!parts) return rrule;
  parts.set('COUNT', String(count));
  parts.delete('UNTIL');
  return PART_ORDER.filter((key) => parts.has(key))
    .map((key) => `${key}=${parts.get(key) ?? ''}`)
    .join(';');
}
