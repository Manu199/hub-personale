import { addDays, isoWeekday } from '../dates';

/**
 * Quick capture from the Home: one line becomes a diary entry (default), a to-do (`t: …`) or an
 * event (`e: …`). To-do and events understand a leading date and time in Italian:
 *   t: domani compra il latte          → to-do due tomorrow
 *   t: ven 18:00 chiama Marco          → to-do due Friday at 18:00
 *   e: domani 18:00 palestra           → event tomorrow 18:00-19:00
 *   e: 12/12 alle 9-11 verifica reti   → event on 12 December 9:00-11:00
 *   e: sabato cena dai nonni           → all-day event on Saturday
 * `d: …` forces a diary entry (for a text that starts like a command).
 */
export type CaptureParse =
  | { kind: 'entry'; body: string }
  | { kind: 'task'; title: string; dueDate: string | null; dueTime: string | null }
  | {
      kind: 'event';
      title: string;
      date: string;
      /** null = all-day. */
      startTime: string | null;
      endTime: string | null;
    }
  | { kind: 'invalid'; message: string };

const WEEKDAYS: Record<string, number> = {
  lun: 1,
  lunedi: 1,
  mar: 2,
  martedi: 2,
  mer: 3,
  mercoledi: 3,
  gio: 4,
  giovedi: 4,
  ven: 5,
  venerdi: 5,
  sab: 6,
  sabato: 6,
  dom: 7,
  domenica: 7,
};

const MONTHS: Record<string, number> = {
  gen: 1,
  gennaio: 1,
  feb: 2,
  febbraio: 2,
  mar: 3,
  marzo: 3,
  apr: 4,
  aprile: 4,
  mag: 5,
  maggio: 5,
  giu: 6,
  giugno: 6,
  lug: 7,
  luglio: 7,
  ago: 8,
  agosto: 8,
  set: 9,
  settembre: 9,
  ott: 10,
  ottobre: 10,
  nov: 11,
  novembre: 11,
  dic: 12,
  dicembre: 12,
};

/** "lunedì" → "lunedi", "Venerdì." → "venerdi". */
function normalizeWord(word: string): string {
  return word.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[.,]$/, '');
}

function isRealDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function formatDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** A day and month without year: this year, or next year if that day has already passed. */
function upcoming(today: string, month: number, day: number): string | null {
  const year = Number(today.slice(0, 4));
  if (!isRealDate(year, month, day) && !isRealDate(year + 1, month, day)) return null;
  const thisYear = isRealDate(year, month, day) ? formatDate(year, month, day) : null;
  if (thisYear !== null && thisYear >= today) return thisYear;
  return isRealDate(year + 1, month, day) ? formatDate(year + 1, month, day) : null;
}

function time(hours: string, minutes: string | undefined): string | null {
  const h = Number(hours);
  const m = minutes === undefined ? 0 : Number(minutes);
  if (h > 23 || m > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

interface Leading {
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  rest: string;
  error: string | null;
}

const TIME_RANGE =
  /^(?:alle\s+|ore\s+|dalle\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(?:-|–|alle)\s*(\d{1,2})(?:[:.](\d{2}))?(?=\s|$)/i;
const TIME_WITH_MINUTES = /^(?:alle\s+|ore\s+)?(\d{1,2})[:.](\d{2})(?=\s|$)/i;
const TIME_WITH_WORD = /^(?:alle|ore)\s+(\d{1,2})(?=\s|$)/i;
const NUMERIC_DATE = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2}|\d{4}))?(?=\s|$)/;
const DAY_MONTH = /^(?:il\s+)?(\d{1,2})\s+([a-zA-Z]+)(?:\s+(\d{4}))?(?=\s|$)/;

/** Reads date and time tokens at the start of the text, in any order. */
function readLeading(text: string, today: string): Leading {
  const result: Leading = { date: null, startTime: null, endTime: null, rest: text, error: null };
  let rest = text.trim();
  for (let guard = 0; guard < 4 && rest !== ''; guard += 1) {
    let match: RegExpMatchArray | null;
    const firstWord = normalizeWord(rest.split(/\s+/)[0] ?? '');
    if (result.startTime === null && (match = TIME_RANGE.exec(rest))) {
      const start = time(match[1] ?? '', match[2]);
      const end = time(match[3] ?? '', match[4]);
      if (start === null || end === null) return { ...result, error: 'Orario non valido.' };
      result.startTime = start;
      result.endTime = end;
    } else if (
      result.startTime === null &&
      (match = TIME_WITH_MINUTES.exec(rest) ?? TIME_WITH_WORD.exec(rest))
    ) {
      const start = time(match[1] ?? '', match[2]);
      if (start === null) return { ...result, error: 'Orario non valido.' };
      result.startTime = start;
    } else if (result.date === null && ['oggi', 'stasera', 'stamattina'].includes(firstWord)) {
      result.date = today;
      match = [firstWord];
    } else if (result.date === null && firstWord === 'domani') {
      result.date = addDays(today, 1);
      match = [firstWord];
    } else if (result.date === null && firstWord === 'dopodomani') {
      result.date = addDays(today, 2);
      match = [firstWord];
    } else if (result.date === null && WEEKDAYS[firstWord] !== undefined) {
      const target = WEEKDAYS[firstWord];
      result.date = addDays(today, (target - isoWeekday(today) + 7) % 7);
      match = [firstWord];
    } else if (result.date === null && (match = NUMERIC_DATE.exec(rest))) {
      const day = Number(match[1]);
      const month = Number(match[2]);
      const yearText = match[3];
      if (yearText === undefined) {
        result.date = upcoming(today, month, day);
      } else {
        const year = yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText);
        result.date = isRealDate(year, month, day) ? formatDate(year, month, day) : null;
      }
      if (result.date === null) return { ...result, error: `Data non valida: ${match[0]}.` };
    } else if (
      result.date === null &&
      (match = DAY_MONTH.exec(rest)) &&
      MONTHS[normalizeWord(match[2] ?? '')] !== undefined
    ) {
      const day = Number(match[1]);
      const month = MONTHS[normalizeWord(match[2] ?? '')] ?? 0;
      const year = match[3] === undefined ? null : Number(match[3]);
      result.date =
        year === null
          ? upcoming(today, month, day)
          : isRealDate(year, month, day)
            ? formatDate(year, month, day)
            : null;
      if (result.date === null) return { ...result, error: `Data non valida: ${match[0]}.` };
    } else {
      break;
    }
    rest = rest.slice(match[0].length).trim();
  }
  result.rest = rest;
  return result;
}

const PREFIX = /^(t|todo|e|ev|evento|d|diario)\s*:\s*/i;

export function parseCapture(input: string, today: string): CaptureParse {
  const text = input.trim();
  if (text === '') return { kind: 'invalid', message: 'Scrivi qualcosa.' };
  const prefix = PREFIX.exec(text);
  const kind = prefix?.[1]?.toLowerCase() ?? 'd';
  const body = prefix ? text.slice(prefix[0].length).trim() : text;
  if (kind === 'd' || kind === 'diario') {
    return body === '' ? { kind: 'invalid', message: 'Scrivi qualcosa.' } : { kind: 'entry', body };
  }

  const leading = readLeading(body, today);
  if (leading.error !== null) return { kind: 'invalid', message: leading.error };
  const title = leading.rest;
  const isTask = kind === 't' || kind === 'todo';
  if (title === '') {
    return {
      kind: 'invalid',
      message: isTask ? 'Scrivi cosa c’è da fare.' : 'Scrivi il titolo dell’evento.',
    };
  }
  if (isTask) {
    if (leading.endTime !== null) {
      return { kind: 'invalid', message: 'Per una to-do indica un solo orario.' };
    }
    return {
      kind: 'task',
      title,
      dueDate: leading.date ?? (leading.startTime === null ? null : today),
      dueTime: leading.startTime,
    };
  }
  const date = leading.date ?? today;
  if (
    leading.startTime !== null &&
    leading.endTime !== null &&
    leading.endTime <= leading.startTime
  ) {
    return { kind: 'invalid', message: 'L’orario di fine deve essere dopo l’inizio.' };
  }
  return {
    kind: 'event',
    title,
    date,
    startTime: leading.startTime,
    endTime: leading.startTime === null ? null : (leading.endTime ?? defaultEnd(leading.startTime)),
  };
}

/** One hour later, capped at 23:59 (an event never crosses midnight by default). */
function defaultEnd(start: string): string {
  const [hours = 0, minutes = 0] = start.split(':').map(Number);
  if (hours >= 23) return '23:59';
  return `${String(hours + 1).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}
