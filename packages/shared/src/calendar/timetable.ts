/**
 * School timetable helpers shared by the API and the web page: Italian national holidays, the
 * days a timetable skips, and dates read from the text of a school calendar (a PDF).
 */

export const TIMETABLE_WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR'] as const;
export type TimetableWeekday = (typeof TIMETABLE_WEEKDAYS)[number];

const DAY_MS = 86_400_000;

function toDate(date: string): Date {
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function fromDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDaysTo(date: string, days: number): string {
  return fromDate(new Date(toDate(date).getTime() + days * DAY_MS));
}

/** "MO".."SU" of a calendar date. */
export function weekdayCode(date: string): 'MO' | 'TU' | 'WE' | 'TH' | 'FR' | 'SA' | 'SU' {
  return (['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const)[toDate(date).getUTCDay()] ?? 'MO';
}

/** Easter Sunday (Gregorian calendar, anonymous algorithm). */
export function easterDate(year: number): string {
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
  return fromDate(new Date(Date.UTC(year, month - 1, day)));
}

/** The national holidays of Italy in a year (the patron saint of each town is not included). */
export function italianHolidays(year: number): { date: string; name: string }[] {
  const y = String(year);
  const easter = easterDate(year);
  return [
    { date: `${y}-01-01`, name: 'Capodanno' },
    { date: `${y}-01-06`, name: 'Epifania' },
    { date: easter, name: 'Pasqua' },
    { date: addDaysTo(easter, 1), name: 'Lunedì dell’Angelo' },
    { date: `${y}-04-25`, name: 'Festa della Liberazione' },
    { date: `${y}-05-01`, name: 'Festa del lavoro' },
    { date: `${y}-06-02`, name: 'Festa della Repubblica' },
    { date: `${y}-08-15`, name: 'Ferragosto' },
    { date: `${y}-11-01`, name: 'Ognissanti' },
    { date: `${y}-12-08`, name: 'Immacolata' },
    { date: `${y}-12-25`, name: 'Natale' },
    { date: `${y}-12-26`, name: 'Santo Stefano' },
  ].sort((a, b) => a.date.localeCompare(b.date));
}

export interface TimetablePeriod {
  startDate: string;
  endDate: string;
  nationalHolidays: boolean;
  breaks: readonly { name: string; from: string; to: string }[];
}

/** Every school day (Monday to Friday) of the period that has no lessons, with the reason. */
export function excludedSchoolDays(period: TimetablePeriod): { date: string; reason: string }[] {
  const holidays = new Map<string, string>();
  if (period.nationalHolidays) {
    const first = Number(period.startDate.slice(0, 4));
    const last = Number(period.endDate.slice(0, 4));
    for (let year = first; year <= last; year += 1) {
      for (const holiday of italianHolidays(year)) holidays.set(holiday.date, holiday.name);
    }
  }
  const result: { date: string; reason: string }[] = [];
  for (let date = period.startDate; date <= period.endDate; date = addDaysTo(date, 1)) {
    const weekday = weekdayCode(date);
    if (weekday === 'SA' || weekday === 'SU') continue;
    const inBreak = period.breaks.find((item) => item.from <= date && date <= item.to);
    const reason = inBreak ? inBreak.name || 'Vacanza' : holidays.get(date);
    if (reason !== undefined) result.push({ date, reason });
  }
  return result;
}

/** Monday-to-Friday days of the period, lessons or not. */
export function weekdaysInPeriod(startDate: string, endDate: string): number {
  let count = 0;
  for (let date = startDate; date <= endDate; date = addDaysTo(date, 1)) {
    const weekday = weekdayCode(date);
    if (weekday !== 'SA' && weekday !== 'SU') count += 1;
  }
  return count;
}

// --- Dates written in a school calendar ---------------------------------------------------------

const MONTHS: Record<string, number> = {
  gennaio: 1,
  febbraio: 2,
  marzo: 3,
  aprile: 4,
  maggio: 5,
  giugno: 6,
  luglio: 7,
  agosto: 8,
  settembre: 9,
  ottobre: 10,
  novembre: 11,
  dicembre: 12,
  gen: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  mag: 5,
  giu: 6,
  lug: 7,
  ago: 8,
  set: 9,
  sett: 9,
  ott: 10,
  nov: 11,
  dic: 12,
};
const MONTH_WORD = Object.keys(MONTHS)
  .sort((a, b) => b.length - a.length)
  .join('|');
const DAY = String.raw`(\d{1,2})(?:°|º)?`;
const TEXT_DATE = String.raw`${DAY}\s+(${MONTH_WORD})\.?(?:\s+(\d{4}))?`;
const NUMERIC_DATE = String.raw`(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})|(\d{1,2})/(\d{1,2})`;
const JOIN = String.raw`\s*(?:al|a|fino\s+al|[-–—])\s*`;

const TEXT_RANGE = new RegExp(
  String.raw`(?:\bdal\s+|\bda\s+)?${DAY}(?:\s+(${MONTH_WORD})\.?(?:\s+(\d{4}))?)?${JOIN}${TEXT_DATE}\b`,
  'giu',
);
const NUMERIC_RANGE = new RegExp(
  String.raw`(?:\bdal\s+)?(${NUMERIC_DATE.replaceAll('(', '(?:')})${JOIN}(${NUMERIC_DATE.replaceAll('(', '(?:')})`,
  'giu',
);
const TEXT_SINGLE = new RegExp(String.raw`\b${TEXT_DATE}\b`, 'giu');
const NUMERIC_SINGLE = new RegExp(String.raw`\b(?:${NUMERIC_DATE})\b`, 'gu');

/** Lines that state when the year starts or ends: they are not holidays. */
const PERIOD_LINE =
  /\b(inizio|avvio|termine|fine|conclusione)\b[^.]*\b(lezioni|attività didattic)/iu;

export interface FoundBreak {
  name: string;
  from: string;
  to: string;
}

function validDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1) return null;
  return fromDate(date);
}

/** The year a date without one belongs to: the one that puts it inside the school year. */
function yearFor(month: number, day: number, startDate: string, endDate: string): number {
  const first = Number(startDate.slice(0, 4));
  const last = Number(endDate.slice(0, 4));
  for (let year = first; year <= last; year += 1) {
    const date = validDate(year, month, day);
    if (date && date >= startDate && date <= endDate) return year;
  }
  return month >= 8 ? first : last;
}

function fullYear(text: string | undefined): number | undefined {
  if (text === undefined) return undefined;
  const value = Number(text);
  return text.length === 2 ? 2000 + value : value;
}

function makeDate(
  day: number,
  month: number,
  year: number | undefined,
  period: { startDate: string; endDate: string },
): string | null {
  return validDate(year ?? yearFor(month, day, period.startDate, period.endDate), month, day);
}

function parseNumeric(text: string, period: { startDate: string; endDate: string }) {
  const match = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?$/u.exec(text.trim());
  if (!match) return null;
  return makeDate(Number(match[1]), Number(match[2]), fullYear(match[3]), period);
}

/** A short name for a break: the words on its line, without the dates. */
function labelOf(line: string, dateText: string): string {
  const label = line
    .replace(dateText, ' ')
    .replace(/\b(dal|al|da|fino)\b/giu, ' ')
    .replace(/[:;,()–—-]+/gu, ' ')
    .replace(
      /(?<!\p{L})(lunedì|martedì|mercoledì|giovedì|venerdì|sabato|domenica)(?!\p{L})/giu,
      ' ',
    )
    .replace(/\s+/gu, ' ')
    .trim();
  return label.slice(0, 80);
}

/**
 * Days off read from the text of a school calendar: ranges ("dal 23 dicembre al 6 gennaio",
 * "23/12/2026 - 06/01/2027") and single days ("1 novembre", "02/11/2026"). Dates without a year
 * take the one inside the school year; lines about the start or end of lessons are skipped.
 * Only a proposal: the page shows them for the owner to check.
 */
export function findSchoolBreaks(
  text: string,
  period: { startDate: string; endDate: string },
): FoundBreak[] {
  const found = new Map<string, FoundBreak>();
  const add = (from: string | null, to: string | null, name: string) => {
    if (!from || !to || to < from) return;
    if (to < period.startDate || from > period.endDate) return;
    const key = `${from}|${to}`;
    if (!found.has(key)) found.set(key, { name, from, to });
  };

  for (const raw of text.split(/\r?\n/u)) {
    let line = raw.replace(/\s+/gu, ' ').trim();
    if (line === '' || PERIOD_LINE.test(line)) continue;
    const original = line;
    const mask = (match: string) => {
      line = line.replace(match, ' '.repeat(match.length));
    };

    for (const match of original.matchAll(TEXT_RANGE)) {
      const [whole, d1, m1, y1, d2, m2, y2] = match;
      const month2 = MONTHS[(m2 ?? '').toLowerCase()];
      if (month2 === undefined) continue;
      const to = makeDate(Number(d2), month2, fullYear(y2), period);
      let month1 = m1 ? MONTHS[m1.toLowerCase()] : month2;
      if (month1 === undefined) continue;
      // "dal 28 al 3 gennaio": the first day is in the month before.
      if (!m1 && Number(d1) > Number(d2)) month1 = month2 === 1 ? 12 : month2 - 1;
      let from = makeDate(Number(d1), month1, fullYear(y1), period);
      if (from && to && from > to && !y1) {
        from = makeDate(Number(d1), month1, Number(to.slice(0, 4)) - 1, period);
      }
      add(from, to, labelOf(original, whole));
      mask(whole);
    }
    for (const match of line.matchAll(NUMERIC_RANGE)) {
      const [whole, first, second] = match;
      add(
        parseNumeric(first ?? '', period),
        parseNumeric(second ?? '', period),
        labelOf(original, whole),
      );
      mask(whole);
    }
    for (const match of line.matchAll(TEXT_SINGLE)) {
      const [whole, d, m, y] = match;
      const month = MONTHS[(m ?? '').toLowerCase()];
      if (month === undefined) continue;
      const date = makeDate(Number(d), month, fullYear(y), period);
      add(date, date, labelOf(original, whole));
      mask(whole);
    }
    for (const match of line.matchAll(NUMERIC_SINGLE)) {
      const date = parseNumeric(match[0], period);
      add(date, date, labelOf(original, match[0]));
    }
  }
  return [...found.values()].sort((a, b) => a.from.localeCompare(b.from));
}

// --- School calendars drawn as a table (months across, days down) --------------------------------

/** A piece of text of a PDF page with its position (points, y grows upwards). */
export interface TextPiece {
  x: number;
  y: number;
  text: string;
}

export interface SchoolGrid {
  /** Days marked «Inizio» and «Fine», when present. */
  startDate: string | null;
  endDate: string | null;
  breaks: FoundBreak[];
  /** Other words in the table (distance learning, exams…): not days off unless the owner says so. */
  others: { label: string; days: number; periods: FoundBreak[] }[];
}

const WEEKDAY_NAMES_IT = [
  'domenica',
  'lunedì',
  'martedì',
  'mercoledì',
  'giovedì',
  'venerdì',
  'sabato',
];
const DAY_OFF =
  /vacanz|natal|pasqu|carneval|patron|\bfest|\bponte\b|\bsanti\b|\bsan(to|ta)?\s|immacolat|epifani|capodann|liberazion|lavorator|repubblic|sospension|chiusur|ferragosto/iu;

function isWeekend(date: string): boolean {
  const weekday = weekdayCode(date);
  return weekday === 'SA' || weekday === 'SU';
}

/** Days with the same label become periods; a weekend in between does not split them. */
function toPeriods(name: string, dates: readonly string[]): FoundBreak[] {
  const periods: FoundBreak[] = [];
  for (const date of [...dates].sort()) {
    const last = periods.at(-1);
    let next = last ? addDaysTo(last.to, 1) : date;
    while (next < date && isWeekend(next)) next = addDaysTo(next, 1);
    if (last && next === date) last.to = date;
    else periods.push({ name, from: date, to: date });
  }
  // A lone Saturday or Sunday takes no lesson away.
  return periods.filter((period) => {
    for (let date = period.from; date <= period.to; date = addDaysTo(date, 1)) {
      if (!isWeekend(date)) return true;
    }
    return false;
  });
}

/**
 * Reads a school calendar drawn as a table: a row with the names of the months, the day numbers
 * on the left, and in each cell the weekday and maybe a label («ma Immacolata»). The weekday
 * must match the date, so a table of another year or of another kind gives null.
 */
export function readSchoolGrid(
  pieces: readonly TextPiece[],
  period: { startDate: string },
): SchoolGrid | null {
  const months = pieces
    .map((piece) => ({ ...piece, month: MONTHS[piece.text.trim().toLowerCase()] }))
    .filter((piece): piece is TextPiece & { month: number } => piece.month !== undefined);
  const header = months
    .map((piece) => months.filter((other) => Math.abs(other.y - piece.y) < 2))
    .reduce<typeof months>((best, row) => (row.length > best.length ? row : best), [])
    .sort((a, b) => a.x - b.x);
  const first = header[0];
  if (!first || header.length < 3) return null;

  const rows = pieces
    .filter(
      (piece) => piece.y < first.y && piece.x < first.x && /^\d{1,2}$/u.test(piece.text.trim()),
    )
    .map((piece) => ({ day: Number(piece.text), y: piece.y }));
  if (rows.length < 28) return null;
  const rowHeight = (Math.max(...rows.map((r) => r.y)) - Math.min(...rows.map((r) => r.y))) / 30;

  const title = /\b(20\d{2})\s*[-–/]\s*(?:20)?\d{2}\b/u.exec(pieces.map((p) => p.text).join(' '));
  const year = Number(title?.[1] ?? period.startDate.slice(0, 4));

  const cells = new Map<string, TextPiece[]>();
  for (const piece of pieces) {
    if (piece.y >= first.y || piece.text.trim() === '') continue;
    const column = header.findLast((month) => month.x <= piece.x + 2);
    const row = rows.find((item) => Math.abs(item.y - piece.y) <= rowHeight / 2);
    if (!column || !row) continue;
    const date = validDate(column.month >= 8 ? year : year + 1, column.month, row.day);
    if (date) cells.set(date, [...(cells.get(date) ?? []), piece]);
  }

  let right = 0;
  let wrong = 0;
  const labels = new Map<string, { label: string; dates: string[] }>();
  for (const [date, cell] of cells) {
    const text = cell
      .sort((a, b) => a.x - b.x)
      .map((piece) => piece.text.trim())
      .join(' ');
    const [word = '', ...rest] = text.split(/\s+/u);
    const written = word.toLowerCase();
    if (!WEEKDAY_NAMES_IT.some((name) => name.startsWith(written))) continue;
    if (WEEKDAY_NAMES_IT[toDate(date).getUTCDay()]?.startsWith(written) !== true) {
      wrong += 1;
      continue;
    }
    right += 1;
    // «Mobilità 2», «Mobilità 3»: the same label.
    const label = rest
      .join(' ')
      .replace(/\s*\d+$/u, '')
      .slice(0, 80);
    if (label === '') continue;
    const known = labels.get(label.toLowerCase()) ?? { label, dates: [] };
    known.dates.push(date);
    labels.set(label.toLowerCase(), known);
  }
  if (right < 28 || wrong * 10 > right) return null;

  const grid: SchoolGrid = { startDate: null, endDate: null, breaks: [], others: [] };
  for (const { label, dates } of labels.values()) {
    dates.sort();
    if (/^(inizio|avvio)\b/iu.test(label)) grid.startDate = dates[0] ?? null;
    else if (/^(fine|termine)\b/iu.test(label)) grid.endDate = dates.at(-1) ?? null;
    else {
      const periods = toPeriods(label, dates);
      if (periods.length === 0) continue;
      if (DAY_OFF.test(label)) grid.breaks.push(...periods);
      else {
        const days = dates.filter((date) => !isWeekend(date)).length;
        grid.others.push({ label, days, periods });
      }
    }
  }
  grid.breaks.sort((a, b) => a.from.localeCompare(b.from));
  return grid;
}
