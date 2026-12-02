import { APP_TIMEZONE } from '../constants';

/**
 * The subset of RFC 5545 recurrence rules that the event form can edit. The server accepts any
 * valid RRULE (DAILY…YEARLY); rules outside this subset are shown as "custom" and kept untouched.
 */
export const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const RECURRENCE_FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const;
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number];

/** How a monthly rule repeats: same day number, or the n-th / last weekday of the month. */
export type MonthlyMode = 'monthday' | 'weekday' | 'last-weekday';

export type RecurrenceEnd =
  { kind: 'never' } | { kind: 'until'; date: string } | { kind: 'count'; count: number };

export interface RecurrenceSpec {
  freq: RecurrenceFrequency;
  interval: number;
  /** WEEKLY only: the days of the week (at least one). */
  byDay: Weekday[];
  /** MONTHLY only. */
  monthlyMode: MonthlyMode;
  end: RecurrenceEnd;
}

export const RECURRENCE_COUNT_MAX = 1000;
export const RECURRENCE_INTERVAL_MAX = 99;

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Day of the week of a calendar date ("2026-12-01" → "TU"). */
export function weekdayOf(date: string): Weekday {
  const [year, month, day] = date.split('-').map(Number);
  const index = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1)).getUTCDay();
  // getUTCDay: 0 = Sunday.
  return WEEKDAYS[(index + 6) % 7] ?? 'MO';
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** 1-based position of the weekday in its month ("2026-12-15" → 3, the third Tuesday). */
export function weekdayPosition(date: string): { nth: number; isLast: boolean } {
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number);
  return { nth: Math.ceil(day / 7), isLast: day + 7 > daysInMonth(year, month) };
}

/** A spec with sensible defaults for a series starting on `startDate`. */
export function defaultRecurrence(freq: RecurrenceFrequency, startDate: string): RecurrenceSpec {
  return {
    freq,
    interval: 1,
    byDay: [weekdayOf(startDate)],
    monthlyMode: 'monthday',
    end: { kind: 'never' },
  };
}

/** The local (Italian) calendar day of a UTC UNTIL such as 20270131T225959Z. */
function untilToLocalDate(value: string): string | null {
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (dateOnly) return `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`;
  const utc = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(value);
  if (!utc) return null;
  const ms = Date.UTC(
    Number(utc[1]),
    Number(utc[2]) - 1,
    Number(utc[3]),
    Number(utc[4]),
    Number(utc[5]),
    Number(utc[6]),
  );
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms));
}

/** Splits "FREQ=WEEKLY;BYDAY=MO,TU" into upper-case parts; null on duplicates or garbage. */
export function rruleParts(rrule: string): Map<string, string> | null {
  const parts = new Map<string, string>();
  const body = rrule.trim().replace(/^RRULE:/i, '');
  if (body === '') return null;
  for (const piece of body.split(';')) {
    const [name, value, ...rest] = piece.split('=');
    if (!name || value === undefined || value === '' || rest.length > 0) return null;
    const key = name.trim().toUpperCase();
    if (parts.has(key)) return null;
    parts.set(key, value.trim().toUpperCase());
  }
  return parts;
}

/**
 * Reads a rule into the form's model. Returns null for rules the form cannot represent
 * faithfully (they stay as "custom" and are saved back unchanged).
 */
export function parseRecurrence(rrule: string, startDate: string): RecurrenceSpec | null {
  const parts = rruleParts(rrule);
  if (!parts) return null;
  const freq = parts.get('FREQ');
  if (!freq || !(RECURRENCE_FREQUENCIES as readonly string[]).includes(freq)) return null;
  const known = new Set(['FREQ', 'INTERVAL', 'BYDAY', 'UNTIL', 'COUNT', 'WKST']);
  for (const key of parts.keys()) if (!known.has(key)) return null;
  if (parts.has('WKST') && parts.get('WKST') !== 'MO') return null;

  const interval = parts.has('INTERVAL') ? Number(parts.get('INTERVAL')) : 1;
  if (!Number.isInteger(interval) || interval < 1 || interval > RECURRENCE_INTERVAL_MAX) {
    return null;
  }

  let end: RecurrenceEnd = { kind: 'never' };
  const until = parts.get('UNTIL');
  const count = parts.get('COUNT');
  if (until !== undefined && count !== undefined) return null;
  if (until !== undefined) {
    const date = untilToLocalDate(until);
    if (!date) return null;
    end = { kind: 'until', date };
  } else if (count !== undefined) {
    const n = Number(count);
    if (!Number.isInteger(n) || n < 1 || n > RECURRENCE_COUNT_MAX) return null;
    end = { kind: 'count', count: n };
  }

  const spec: RecurrenceSpec = {
    ...defaultRecurrence(freq as RecurrenceFrequency, startDate),
    interval,
    end,
  };
  const byDay = parts.get('BYDAY');
  if (spec.freq === 'WEEKLY') {
    if (byDay !== undefined) {
      const days = byDay.split(',');
      if (!days.every((day): day is Weekday => (WEEKDAYS as readonly string[]).includes(day))) {
        return null;
      }
      spec.byDay = WEEKDAYS.filter((day) => days.includes(day));
    }
    return spec;
  }
  if (spec.freq === 'MONTHLY' && byDay !== undefined) {
    const match = /^(-1|[1-5])(MO|TU|WE|TH|FR|SA|SU)$/.exec(byDay);
    if (match?.[2] !== weekdayOf(startDate)) return null;
    const position = weekdayPosition(startDate);
    if (match[1] === '-1') {
      if (!position.isLast) return null;
      spec.monthlyMode = 'last-weekday';
    } else {
      if (Number(match[1]) !== position.nth) return null;
      spec.monthlyMode = 'weekday';
    }
    return spec;
  }
  return byDay === undefined ? spec : null;
}

/**
 * Writes the form's model as an RRULE (without the "RRULE:" prefix). UNTIL is written as a
 * date: for timed events the server turns it into the end of that day in UTC, as RFC 5545
 * requires.
 */
export function buildRecurrence(spec: RecurrenceSpec, startDate: string): string {
  const parts = [`FREQ=${spec.freq}`];
  if (spec.interval > 1) parts.push(`INTERVAL=${String(spec.interval)}`);
  if (spec.freq === 'WEEKLY') {
    const days = spec.byDay.length > 0 ? spec.byDay : [weekdayOf(startDate)];
    parts.push(`BYDAY=${WEEKDAYS.filter((day) => days.includes(day)).join(',')}`);
  }
  if (spec.freq === 'MONTHLY' && spec.monthlyMode !== 'monthday') {
    const day = weekdayOf(startDate);
    const nth = spec.monthlyMode === 'last-weekday' ? -1 : weekdayPosition(startDate).nth;
    parts.push(`BYDAY=${String(nth)}${day}`);
  }
  if (spec.end.kind === 'until') parts.push(`UNTIL=${spec.end.date.replaceAll('-', '')}`);
  if (spec.end.kind === 'count') parts.push(`COUNT=${String(spec.end.count)}`);
  return parts.join(';');
}

// --- Italian description ----------------------------------------------------------------------

const WEEKDAY_NAMES: Record<Weekday, string> = {
  MO: 'lunedì',
  TU: 'martedì',
  WE: 'mercoledì',
  TH: 'giovedì',
  FR: 'venerdì',
  SA: 'sabato',
  SU: 'domenica',
};
const ORDINALS = ['primo', 'secondo', 'terzo', 'quarto', 'quinto'];
const MONTH_NAMES = [
  'gennaio',
  'febbraio',
  'marzo',
  'aprile',
  'maggio',
  'giugno',
  'luglio',
  'agosto',
  'settembre',
  'ottobre',
  'novembre',
  'dicembre',
];

function listItalian(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} e ${items.at(-1) ?? ''}`;
}

function formatDateItalian(date: string): string {
  const match = DATE_PATTERN.exec(date);
  if (!match) return date;
  return `${String(Number(match[3]))} ${MONTH_NAMES[Number(match[2]) - 1] ?? ''} ${match[1] ?? ''}`;
}

const WEEKDAYS_MO_FR: Weekday[] = ['MO', 'TU', 'WE', 'TH', 'FR'];
const ORDINALS_FEMININE = ['prima', 'seconda', 'terza', 'quarta', 'quinta'];

/** "il secondo martedì", "l'ultimo venerdì", "la prima domenica", "l'ultima domenica". */
export function monthlyWeekdayPhrase(startDate: string, last: boolean): string {
  const day = weekdayOf(startDate);
  const nth = weekdayPosition(startDate).nth - 1;
  if (day === 'SU')
    return last ? "l'ultima domenica" : `la ${ORDINALS_FEMININE[nth] ?? ''} domenica`;
  return last
    ? `l'ultimo ${WEEKDAY_NAMES[day]}`
    : `il ${ORDINALS[nth] ?? ''} ${WEEKDAY_NAMES[day]}`;
}

/** "Ogni settimana il lunedì e il mercoledì, fino al 31 gennaio 2027". */
export function describeRecurrence(spec: RecurrenceSpec, startDate: string): string {
  const every = (singular: string, plural: string) =>
    spec.interval === 1 ? `Ogni ${singular}` : `Ogni ${String(spec.interval)} ${plural}`;

  let text: string;
  const startDay = weekdayOf(startDate);
  switch (spec.freq) {
    case 'DAILY':
      text = every('giorno', 'giorni');
      break;
    case 'WEEKLY': {
      const days = WEEKDAYS.filter((day) =>
        (spec.byDay.length ? spec.byDay : [startDay]).includes(day),
      );
      const isWeekdays =
        days.length === 5 &&
        WEEKDAYS_MO_FR.every((day) => days.includes(day)) &&
        spec.interval === 1;
      text = isWeekdays
        ? 'Ogni giorno feriale (lun-ven)'
        : `${every('settimana', 'settimane')} ${listItalian(
            days.map((day) => (day === 'SU' ? 'la domenica' : `il ${WEEKDAY_NAMES[day]}`)),
          )}`;
      break;
    }
    case 'MONTHLY': {
      const base = every('mese', 'mesi');
      if (spec.monthlyMode === 'monthday') {
        text = `${base} il giorno ${String(Number(startDate.slice(8, 10)))}`;
      } else {
        text = `${base} ${monthlyWeekdayPhrase(startDate, spec.monthlyMode === 'last-weekday')}`;
      }
      break;
    }
    case 'YEARLY':
      text = `${every('anno', 'anni')} il ${formatDateItalian(startDate).replace(/ \d{4}$/, '')}`;
      break;
  }
  if (spec.end.kind === 'until') text += `, fino al ${formatDateItalian(spec.end.date)}`;
  if (spec.end.kind === 'count') {
    text += spec.end.count === 1 ? ', una volta' : `, ${String(spec.end.count)} volte`;
  }
  return text;
}
