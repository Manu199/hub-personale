import { Temporal } from 'temporal-polyfill';
import { APP_TIMEZONE, type MarketState } from '@qg/shared';

/**
 * Local calendar of trading hours and holidays for the exchanges QG follows, used when the
 * provider does not say whether a market is open (and to tell when it opens next). Hours are in
 * each exchange's own time zone, so DST differences between Italy and New York are handled.
 */
export type ExchangeId = 'US' | 'MIL' | 'XETRA';

interface ExchangeRules {
  label: string;
  timeZone: string;
  /** Minutes from midnight, local time. */
  pre: number | null;
  open: number;
  close: number;
  post: number | null;
  holidays: (year: number) => Map<string, string>;
  /** Days closing early: date → close (minutes). */
  earlyCloses: (year: number) => Map<string, number>;
}

const pad = (value: number) => String(value).padStart(2, '0');
const dateKey = (date: Temporal.PlainDate) => date.toString();

/** Easter Sunday (Gregorian, anonymous algorithm). */
export function easterSunday(year: number): Temporal.PlainDate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return Temporal.PlainDate.from({ year, month, day });
}

/** n-th weekday (1 = Monday … 7 = Sunday) of a month; n = -1 for the last one. */
function nthWeekday(year: number, month: number, weekday: number, n: number): Temporal.PlainDate {
  if (n > 0) {
    const first = Temporal.PlainDate.from({ year, month, day: 1 });
    const offset = (weekday - first.dayOfWeek + 7) % 7;
    return first.add({ days: offset + (n - 1) * 7 });
  }
  const last = Temporal.PlainDate.from({ year, month, day: 1 })
    .add({ months: 1 })
    .subtract({ days: 1 });
  return last.subtract({ days: (last.dayOfWeek - weekday + 7) % 7 });
}

/** US rule: a Saturday holiday is observed on Friday, a Sunday one on Monday. */
function observed(date: Temporal.PlainDate): Temporal.PlainDate {
  if (date.dayOfWeek === 6) return date.subtract({ days: 1 });
  if (date.dayOfWeek === 7) return date.add({ days: 1 });
  return date;
}

function usHolidays(year: number): Map<string, string> {
  const holidays = new Map<string, string>();
  const add = (date: Temporal.PlainDate, name: string) => holidays.set(dateKey(date), name);
  const newYear = Temporal.PlainDate.from({ year, month: 1, day: 1 });
  // NYSE does not close on Friday 31 December when New Year's Day is a Saturday.
  if (newYear.dayOfWeek !== 6) add(observed(newYear), 'Capodanno');
  add(nthWeekday(year, 1, 1, 3), 'Martin Luther King Day');
  add(nthWeekday(year, 2, 1, 3), 'Presidents Day');
  add(easterSunday(year).subtract({ days: 2 }), 'Venerdì Santo');
  add(nthWeekday(year, 5, 1, -1), 'Memorial Day');
  add(observed(Temporal.PlainDate.from({ year, month: 6, day: 19 })), 'Juneteenth');
  add(observed(Temporal.PlainDate.from({ year, month: 7, day: 4 })), 'Independence Day');
  add(nthWeekday(year, 9, 1, 1), 'Labor Day');
  add(nthWeekday(year, 11, 4, 4), 'Thanksgiving');
  add(observed(Temporal.PlainDate.from({ year, month: 12, day: 25 })), 'Natale');
  return holidays;
}

function usEarlyCloses(year: number): Map<string, number> {
  const early = new Map<string, number>();
  const at13 = 13 * 60;
  const isWeekday = (date: Temporal.PlainDate) => date.dayOfWeek <= 5;
  const july3 = Temporal.PlainDate.from({ year, month: 7, day: 3 });
  if (isWeekday(july3) && Temporal.PlainDate.from({ year, month: 7, day: 4 }).dayOfWeek <= 5) {
    early.set(dateKey(july3), at13);
  }
  early.set(dateKey(nthWeekday(year, 11, 4, 4).add({ days: 1 })), at13);
  const christmasEve = Temporal.PlainDate.from({ year, month: 12, day: 24 });
  if (isWeekday(christmasEve)) early.set(dateKey(christmasEve), at13);
  return early;
}

function europeanHolidays(year: number, ferragosto: boolean): Map<string, string> {
  const holidays = new Map<string, string>();
  const fixed: [number, number, string][] = [
    [1, 1, 'Capodanno'],
    [5, 1, 'Festa dei lavoratori'],
    [12, 24, 'Vigilia di Natale'],
    [12, 25, 'Natale'],
    [12, 26, 'Santo Stefano'],
    [12, 31, 'San Silvestro'],
  ];
  if (ferragosto) fixed.push([8, 15, 'Ferragosto']);
  for (const [month, day, name] of fixed) {
    holidays.set(dateKey(Temporal.PlainDate.from({ year, month, day })), name);
  }
  const easter = easterSunday(year);
  holidays.set(dateKey(easter.subtract({ days: 2 })), 'Venerdì Santo');
  holidays.set(dateKey(easter.add({ days: 1 })), 'Lunedì dell’Angelo');
  return holidays;
}

const EXCHANGES: Record<ExchangeId, ExchangeRules> = {
  US: {
    label: 'Wall Street',
    timeZone: 'America/New_York',
    pre: 4 * 60,
    open: 9 * 60 + 30,
    close: 16 * 60,
    post: 20 * 60,
    holidays: usHolidays,
    earlyCloses: usEarlyCloses,
  },
  MIL: {
    label: 'Borsa Italiana',
    timeZone: 'Europe/Rome',
    pre: 8 * 60,
    open: 9 * 60,
    close: 17 * 60 + 30,
    post: null,
    holidays: (year) => europeanHolidays(year, true),
    earlyCloses: () => new Map(),
  },
  XETRA: {
    label: 'Xetra',
    timeZone: 'Europe/Berlin',
    pre: 8 * 60,
    open: 9 * 60,
    close: 17 * 60 + 30,
    post: null,
    holidays: (year) => europeanHolidays(year, false),
    earlyCloses: () => new Map(),
  },
};

export function exchangeLabel(id: ExchangeId): string {
  return EXCHANGES[id].label;
}

/** The exchange of a Yahoo-style symbol, or null for ones QG has no calendar for. */
export function exchangeFor(symbol: string): ExchangeId | null {
  if (symbol.startsWith('^') || symbol.includes('=')) return null;
  // Yahoo crypto pairs ("BTC-USD") trade around the clock on no exchange.
  if (/-(USD|EUR)$/.test(symbol)) return null;
  const dot = symbol.lastIndexOf('.');
  if (dot === -1) return 'US';
  const suffix = symbol.slice(dot + 1);
  if (suffix === 'MI') return 'MIL';
  if (suffix === 'DE' || suffix === 'F') return 'XETRA';
  // "BRK.B"-style class suffixes are US listings.
  if (/^[A-C]$/.test(suffix)) return 'US';
  return null;
}

function holidayName(id: ExchangeId, date: Temporal.PlainDate): string | null {
  if (date.dayOfWeek >= 6) return date.dayOfWeek === 6 ? 'sabato' : 'domenica';
  return EXCHANGES[id].holidays(date.year).get(dateKey(date)) ?? null;
}

const romeTime = (zoned: Temporal.ZonedDateTime) => {
  const rome = zoned.withTimeZone(APP_TIMEZONE);
  return `${pad(rome.hour)}:${pad(rome.minute)}`;
};
const WEEKDAYS = ['', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];

/** Whether the exchange is open now and, in Italian, when it closes or opens next. */
export function exchangeStatus(
  id: ExchangeId,
  now: number,
): { state: MarketState; detail: string } {
  const rules = EXCHANGES[id];
  const zoned = Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(rules.timeZone);
  const today = zoned.toPlainDate();
  const minutes = zoned.hour * 60 + zoned.minute;
  const at = (date: Temporal.PlainDate, minute: number) =>
    date.toZonedDateTime({
      timeZone: rules.timeZone,
      plainTime: new Temporal.PlainTime(Math.floor(minute / 60), minute % 60),
    });

  const holiday = holidayName(id, today);
  if (!holiday) {
    const close = rules.earlyCloses(today.year).get(dateKey(today)) ?? rules.close;
    if (minutes >= rules.open && minutes < close) {
      return { state: 'open', detail: `Chiude alle ${romeTime(at(today, close))}` };
    }
    if (rules.pre !== null && minutes >= rules.pre && minutes < rules.open) {
      return { state: 'pre', detail: `Apre alle ${romeTime(at(today, rules.open))}` };
    }
    if (rules.post !== null && minutes >= close && minutes < rules.post) {
      return { state: 'post', detail: `After-hours fino alle ${romeTime(at(today, rules.post))}` };
    }
  }

  // Closed: find the next trading day (at most a couple of weeks ahead).
  let next = minutes < rules.open && !holiday ? today : today.add({ days: 1 });
  for (let i = 0; i < 15 && holidayName(id, next) !== null; i += 1) next = next.add({ days: 1 });
  const opening = at(next, rules.open);
  const romeDate = opening.withTimeZone(APP_TIMEZONE).toPlainDate();
  const todayRome = Temporal.Instant.fromEpochMilliseconds(now)
    .toZonedDateTimeISO(APP_TIMEZONE)
    .toPlainDate();
  const when = romeDate.equals(todayRome)
    ? 'oggi'
    : romeDate.equals(todayRome.add({ days: 1 }))
      ? 'domani'
      : WEEKDAYS[romeDate.dayOfWeek];
  const reason = holiday && holiday !== 'sabato' && holiday !== 'domenica' ? `${holiday}. ` : '';
  return { state: 'closed', detail: `${reason}Apre ${when ?? ''} alle ${romeTime(opening)}` };
}

export const EXCHANGE_IDS: ExchangeId[] = ['US', 'MIL', 'XETRA'];
