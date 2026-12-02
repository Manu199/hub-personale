import { Temporal } from 'temporal-polyfill';
import type { Timing } from './recurrence';

/**
 * Minimal, strict iCalendar (RFC 5545) writer for the subscription feed. Recurring series are
 * published as RRULE + EXDATE + RECURRENCE-ID overrides (not expanded), exactly like a CalDAV
 * server would, so phone calendars handle them natively and the data model maps 1:1 to a future
 * CalDAV sync.
 */

const CRLF = '\r\n';
const MAX_LINE_OCTETS = 75;

/** TEXT escaping (RFC 5545 §3.3.11). */
export function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** Folds a content line at 75 octets without splitting a UTF-8 character (§3.1). */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= MAX_LINE_OCTETS) return line;
  const pieces: string[] = [];
  let current = '';
  let currentOctets = 0;
  for (const char of line) {
    const octets = encoder.encode(char).length;
    // Continuation lines start with a space, which counts towards their 75 octets.
    const limit = pieces.length === 0 ? MAX_LINE_OCTETS : MAX_LINE_OCTETS - 1;
    if (currentOctets + octets > limit) {
      pieces.push(current);
      current = '';
      currentOctets = 0;
    }
    current += char;
    currentOctets += octets;
  }
  pieces.push(current);
  return pieces.join(`${CRLF} `);
}

const pad = (value: number, length = 2) => String(value).padStart(length, '0');

/** 20261201T170000Z */
export function utcStamp(ms: number): string {
  return new Date(ms)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

/** 20261201 */
export function dateValue(date: string): string {
  return date.replaceAll('-', '');
}

/** Local wall time in the zone: 20261201T180000 */
export function localStamp(ms: number, timeZone: string): string {
  const zoned = Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(timeZone);
  return `${pad(zoned.year, 4)}${pad(zoned.month)}${pad(zoned.day)}T${pad(zoned.hour)}${pad(zoned.minute)}${pad(zoned.second)}`;
}

/** DTSTART/DTEND/RECURRENCE-ID property for a date or a zoned instant. */
export function dateProperty(
  name: string,
  value: { date: string } | { ms: number },
  timeZone: string,
): string {
  return 'date' in value
    ? `${name};VALUE=DATE:${dateValue(value.date)}`
    : `${name};TZID=${timeZone}:${localStamp(value.ms, timeZone)}`;
}

export function timingProperties(timing: Timing, timeZone: string): string[] {
  return timing.allDay
    ? [
        dateProperty('DTSTART', { date: timing.startDate }, timeZone),
        dateProperty('DTEND', { date: timing.endDate }, timeZone),
      ]
    : [
        dateProperty('DTSTART', { ms: timing.startAt }, timeZone),
        dateProperty('DTEND', { ms: timing.endAt }, timeZone),
      ];
}

// --- VTIMEZONE ------------------------------------------------------------------------------

const WEEKDAY_CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

function formatOffset(nanoseconds: number): string {
  const totalMinutes = Math.round(nanoseconds / 60e9);
  const sign = totalMinutes < 0 ? '-' : '+';
  const abs = Math.abs(totalMinutes);
  return `${sign}${pad(Math.floor(abs / 60))}${pad(abs % 60)}`;
}

/**
 * VTIMEZONE built from the zone's current rules: the two transitions of this year become yearly
 * RRULEs ("last Sunday of March at 02:00"). Zones without daylight saving get a single STANDARD.
 * Calendars that know the IANA name (all the common ones) use it anyway; this keeps the file
 * valid and self-contained for the others.
 */
export function vtimezone(timeZone: string, year: number): string[] {
  const start = Temporal.PlainDate.from({ year, month: 1, day: 1 }).toZonedDateTime({ timeZone });
  const transitions: Temporal.ZonedDateTime[] = [];
  let cursor: Temporal.ZonedDateTime | null = start;
  while (transitions.length < 2) {
    cursor = cursor.getTimeZoneTransition('next');
    if (cursor?.year !== year) break;
    transitions.push(cursor);
  }
  const lines = ['BEGIN:VTIMEZONE', `TZID:${timeZone}`];
  if (transitions.length < 2) {
    const offset = formatOffset(start.offsetNanoseconds);
    lines.push(
      'BEGIN:STANDARD',
      'DTSTART:19700101T000000',
      `TZOFFSETFROM:${offset}`,
      `TZOFFSETTO:${offset}`,
      'END:STANDARD',
    );
  } else {
    for (const transition of transitions) {
      const before = transition.subtract({ nanoseconds: 1 }).offsetNanoseconds;
      const after = transition.offsetNanoseconds;
      const kind = after > before ? 'DAYLIGHT' : 'STANDARD';
      // Wall time of the transition expressed in the offset in force before it (RFC 5545).
      const beforeOffset = formatOffset(before);
      const wall = transition
        .toInstant()
        .toZonedDateTimeISO(`${beforeOffset.slice(0, 3)}:${beforeOffset.slice(3)}`);
      const daysInMonth = transition.daysInMonth;
      const nth = transition.day + 7 > daysInMonth ? -1 : Math.ceil(transition.day / 7);
      const weekday = WEEKDAY_CODES[transition.dayOfWeek - 1] ?? 'SU';
      lines.push(
        `BEGIN:${kind}`,
        `DTSTART:${pad(1970, 4)}0101T${pad(wall.hour)}${pad(wall.minute)}00`,
        `RRULE:FREQ=YEARLY;BYMONTH=${String(transition.month)};BYDAY=${String(nth)}${weekday}`,
        `TZOFFSETFROM:${formatOffset(before)}`,
        `TZOFFSETTO:${formatOffset(after)}`,
        `END:${kind}`,
      );
    }
  }
  lines.push('END:VTIMEZONE');
  return lines;
}

// --- Calendar -------------------------------------------------------------------------------

export interface IcsCalendar {
  name: string;
  timeZone: string;
  /** Year whose rules describe the zone. */
  year: number;
  components: string[][];
}

export function serializeCalendar(calendar: IcsCalendar): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//QG//Quartier Generale//IT',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(calendar.name)}`,
    `X-WR-TIMEZONE:${calendar.timeZone}`,
    // Hints for how often subscribers should refresh.
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...vtimezone(calendar.timeZone, calendar.year),
    ...calendar.components.flat(),
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join(CRLF) + CRLF;
}
