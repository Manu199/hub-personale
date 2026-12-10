import { createHash } from 'node:crypto';
import {
  addDays,
  isValidDate,
  sogiAgendaItemSchema,
  type SchoolEventKind,
  type SogiAgendaItem,
} from '@qg/shared';
import { fromRomeWallTime, localDateOf } from '../../lib/time';

/**
 * Turns the items of the register agenda into calendar events: dates read as Italian wall-clock
 * time whatever their spelling, the HTML description reduced to plain text, the subject and the
 * kind (test, homework, appointment) found in the words. Pure functions: no I/O, no clock.
 */

const MAX_TITLE = 300;
const MAX_DESCRIPTION = 5000;
const DEFAULT_DURATION_MS = 60 * 60_000;

// --- Dates ----------------------------------------------------------------------------------

export interface SogiDateTime {
  /** Italian calendar day ("2026-12-11"); for a value with an offset, the day in Italy. */
  date: string;
  /** "22:00", or null for a bare date. */
  time: string | null;
  /** The UTC instant (ms) when there is a time; null for a bare date. */
  instant: number | null;
}

const ISO_LIKE =
  /^(\d{4})-(\d{2})-(\d{2})(?:(?:[T ]\s*(\d{1,2})|(\d{2})):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;
const ITALIAN = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T,]+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?)?$/;

const pad = (value: number) => String(value).padStart(2, '0');

/**
 * Reads the date formats seen in the register and their likely variants:
 * "2026-12-11T21:00", "2026-12-1122:00" (no "T"), "2026-12-11 21:00:00", "2026-12-11",
 * "2026-12-11T20:00:00Z" / "+01:00", "11/12/2026 21:00". Times without an offset are Italian
 * wall-clock time (Europe/Rome, summer time included). Impossible dates return null.
 */
export function parseSogiDateTime(value: string): SogiDateTime | null {
  const text = value.trim();
  let year: number, month: number, day: number;
  let hour: number | null = null;
  let minute = 0;
  let offset: string | null = null;
  const iso = ISO_LIKE.exec(text);
  const italian = iso ? null : ITALIAN.exec(text);
  if (iso) {
    [year, month, day] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
    const hourText = iso[4] ?? iso[5];
    if (hourText !== undefined) {
      hour = Number(hourText);
      minute = Number(iso[6]);
    }
    offset = iso[8] ?? null;
  } else if (italian) {
    [day, month, year] = [Number(italian[1]), Number(italian[2]), Number(italian[3])];
    if (italian[4] !== undefined) {
      hour = Number(italian[4]);
      minute = Number(italian[5]);
    }
  } else {
    return null;
  }
  const date = `${String(year)}-${pad(month)}-${pad(day)}`;
  if (!isValidDate(date)) return null;
  if (hour === null) {
    // "2026-12-11Z" is not a meaningful value.
    return offset === null ? { date, time: null, instant: null } : null;
  }
  if (hour > 23 || minute > 59) return null;
  if (offset !== null) {
    const normalizedOffset =
      offset.toUpperCase() === 'Z' ? 'Z' : `${offset.slice(0, 3)}:${offset.slice(-2)}`;
    const instant = Date.parse(`${date}T${pad(hour)}:${pad(minute)}:00${normalizedOffset}`);
    if (Number.isNaN(instant)) return null;
    const local = localDateOf(instant);
    const shown = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Rome',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(instant);
    return { date: local, time: shown, instant };
  }
  return {
    date,
    time: `${pad(hour)}:${pad(minute)}`,
    instant: fromRomeWallTime(date, hour, minute),
  };
}

/** "2026-12-1122:00" → "2026-12-11T22:00"; "2026-12-11" stays a date; null if unreadable. */
export function normalizeSogiDateTime(value: string): string | null {
  const parsed = parseSogiDateTime(value);
  if (!parsed) return null;
  return parsed.time === null ? parsed.date : `${parsed.date}T${parsed.time}`;
}

// --- HTML -----------------------------------------------------------------------------------

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  agrave: 'à',
  aacute: 'á',
  egrave: 'è',
  eacute: 'é',
  igrave: 'ì',
  iacute: 'í',
  ograve: 'ò',
  oacute: 'ó',
  ugrave: 'ù',
  uacute: 'ú',
  Agrave: 'À',
  Egrave: 'È',
  Eacute: 'É',
  Igrave: 'Ì',
  Ograve: 'Ò',
  Ugrave: 'Ù',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  laquo: '«',
  raquo: '»',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  deg: '°',
  euro: '€',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, entity: string) => {
    if (entity.startsWith('#')) {
      const code =
        entity[1] === 'x' || entity[1] === 'X'
          ? Number.parseInt(entity.slice(2), 16)
          : Number.parseInt(entity.slice(1), 10);
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    }
    return NAMED_ENTITIES[entity] ?? whole;
  });
}

/** The register repeats the date in the description: that line adds nothing. */
const DATE_LINE = /^data e ora dell['’]evento\b/i;

/**
 * Plain-text lines of an HTML fragment: block ends and <br> become line breaks, tags go,
 * entities are decoded, blank lines and the register's own "Data e ora dell'evento" line drop.
 * Never rendered as HTML anywhere, so nothing in it can run in the browser.
 */
export function htmlToLines(html: string): string[] {
  const text = html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|ul|ol|table|blockquote)\s*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ');
  return decodeEntities(text)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line !== '' && !DATE_LINE.test(line));
}

// --- Subject and kind ------------------------------------------------------------------------

const MATERIA = /\bmateri[ae]\s*[:\-–]\s*([^\n.;,()]+)/iu;
/**
 * An activity, its usual adjectives, up to four more words, then "di"/"in" and the subject:
 * "Verifica scritta di Storia", "Consegna della relazione di Informatica".
 */
const ACTIVITY =
  /\b(?:verific\w*|interrogazion\w*|compit\w*|prov[ae]|test|esercitazion\w*|recuper\w*|consegn\w*|lezion\w*|ripass\w*|approfondiment\w*)\b(?:\s+(?:scritt\w*|oral\w*|pratic\w*|grafic\w*|sommativ\w*|formativ\w*|in classe|a casa|di recupero))*(?:\s+[\p{L}'’]+){0,4}?\s+(?:di|in)\s+(.+)$/iu;
/** Words that end a subject: "Matematica pag. 45", "Storia sul Risorgimento", "Inglese entro…". */
const STOP_WORDS = new Set([
  'a',
  'al',
  'alla',
  'alle',
  'argomento',
  'argomenti',
  'cap',
  'capitolo',
  'capitoli',
  'con',
  'da',
  'dal',
  'dalla',
  'dei',
  'del',
  'della',
  'delle',
  'entro',
  'es',
  'esercizi',
  'esercizio',
  'gli',
  'i',
  'il',
  'la',
  'le',
  'libro',
  'lo',
  'modulo',
  'nel',
  'nella',
  'ore',
  'p',
  'pag',
  'pagina',
  'pagine',
  'per',
  'pp',
  'su',
  'sui',
  'sul',
  'sulla',
  'sulle',
  'un',
  'una',
  'unità',
]);
const MAX_SUBJECT_WORDS = 5;

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase('it-IT') + text.slice(1);
}

/** Leading words of `rest` that read as a subject ("Lingua e letteratura italiana"). */
function subjectWords(rest: string): string | null {
  const words: string[] = [];
  for (const raw of rest.split(/\s+/)) {
    const trailing = /[.,;:!?)\]»”"]+$/.test(raw);
    const word = raw.replace(/^[(«“"]+|[.,;:!?)\]»”"]+$/g, '');
    if (word === '' || /\d/.test(word) || STOP_WORDS.has(word.toLocaleLowerCase('it-IT'))) break;
    if (!/^[\p{L}'’-]+$/u.test(word)) break;
    words.push(word);
    if (trailing || words.length === MAX_SUBJECT_WORDS) break;
  }
  // "… di Storia e" (cut at a stop word) must not end with a conjunction.
  while (words.length > 0 && /^(e|ed)$/i.test(words[words.length - 1] ?? '')) words.pop();
  return words.length === 0 ? null : capitalize(words.join(' '));
}

/**
 * The subject, looked for in the description first, then in the title: "Materia: Storia", or
 * the words after "di"/"in" following an activity ("Verifica scritta di Storia" → "Storia").
 */
export function extractSubject(title: string, lines: readonly string[]): string | null {
  for (const line of [...lines, title]) {
    const explicit = MATERIA.exec(line);
    if (explicit?.[1]) {
      const subject = subjectWords(explicit[1].trim());
      if (subject) return subject;
    }
  }
  for (const line of [...lines, title]) {
    const activity = ACTIVITY.exec(line);
    if (activity?.[1]) {
      const subject = subjectWords(activity[1].trim());
      if (subject) return subject;
    }
  }
  return null;
}

/** Test (verifica, interrogazione…), homework, or anything else (appointment, meeting…). */
export function classifyKind(title: string, description: string): SchoolEventKind {
  const text = `${title}\n${description}`.toLocaleLowerCase('it-IT');
  if (
    /verific|interrogaz|compito in classe|compiti in classe|\bprova\b|\bprove\b|\btest\b/.test(text)
  ) {
    return 'verifica';
  }
  if (/compit|eserciz|consegn|da studiare|\bstudiare\b|da fare/.test(text)) return 'compito';
  return 'appuntamento';
}

// --- Items -----------------------------------------------------------------------------------

/** A register item ready to be stored. */
export interface ParsedSchoolEvent {
  /** Identity before duplicates of the same day are told apart (see assignKeys). */
  baseKey: string;
  sourceId: string | null;
  title: string;
  subject: string | null;
  kind: SchoolEventKind;
  description: string;
  allDay: boolean;
  startAt: number | null;
  endAt: number | null;
  startDate: string | null;
  endDate: string | null;
  spanStart: number;
  spanEnd: number;
  sourceColor: string | null;
  contentHash: string;
  raw: unknown;
}

export type ParseOutcome = { ok: true; event: ParsedSchoolEvent } | { ok: false; problem: string };

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/** Lower case, no accents or punctuation, single spaces: "Verifica  Scritta!" = "verifica scritta". */
export function normalizeForKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('it-IT')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function cleanText(text: string, max: number): string {
  const value = text.length > max ? `${text.slice(0, max - 1)}…` : text;
  return value;
}

const describeValue = (value: unknown) =>
  typeof value === 'string' ? `«${value.slice(0, 40)}»` : 'mancante';

/** Reads one item; `position` (1-based) only labels the problems. */
export function parseSogiItem(raw: unknown, position: number): ParseOutcome {
  const parsed = sogiAgendaItemSchema.safeParse(raw);
  if (!parsed.success) {
    const start = typeof raw === 'object' && raw !== null && 'start' in raw ? raw.start : undefined;
    return {
      ok: false,
      problem: `Evento n. ${String(position)}: data di inizio ${describeValue(start)}.`,
    };
  }
  const item: SogiAgendaItem = parsed.data;
  const start = parseSogiDateTime(item.start);
  if (!start) {
    return {
      ok: false,
      problem: `Evento n. ${String(position)}: data di inizio non valida ${describeValue(item.start)}.`,
    };
  }
  const end = item.end ? parseSogiDateTime(item.end) : null;

  const lines = htmlToLines(item.description ?? '');
  const titleLines = htmlToLines(item.title ?? '');
  const titleText = titleLines.join(' ');
  const title = cleanText(
    titleText === '' ? (lines[0] ?? 'Evento del registro') : titleText,
    MAX_TITLE,
  );
  const description = cleanText(lines.join('\n'), MAX_DESCRIPTION);
  const subject = extractSubject(title, lines);
  const kind = classifyKind(title, description);

  const allDay = item.allDay === true || start.time === null;
  let timing: Pick<
    ParsedSchoolEvent,
    'startAt' | 'endAt' | 'startDate' | 'endDate' | 'spanStart' | 'spanEnd'
  >;
  if (allDay) {
    let endDate = end
      ? end.time !== null && end.time !== '00:00'
        ? addDays(end.date, 1)
        : end.date
      : null;
    if (endDate === null || endDate <= start.date) endDate = addDays(start.date, 1);
    timing = {
      startAt: null,
      endAt: null,
      startDate: start.date,
      endDate,
      spanStart: fromRomeWallTime(start.date, 0, 0),
      spanEnd: fromRomeWallTime(endDate, 0, 0),
    };
  } else {
    const startAt = start.instant ?? fromRomeWallTime(start.date, 0, 0);
    const endAt =
      end?.instant !== null && end?.instant !== undefined && end.instant > startAt
        ? end.instant
        : startAt + DEFAULT_DURATION_MS;
    timing = { startAt, endAt, startDate: null, endDate: null, spanStart: startAt, spanEnd: endAt };
  }

  const sourceId =
    item.id === null || item.id === undefined || String(item.id).trim() === ''
      ? null
      : String(item.id).trim();
  const day = timing.startDate ?? localDateOf(timing.spanStart);
  const baseKey = sourceId
    ? sha256(JSON.stringify(['sogi-id', sourceId]))
    : sha256(
        JSON.stringify(['sogi-v1', day, normalizeForKey(title), normalizeForKey(subject ?? '')]),
      );
  const sourceColor =
    item.color && /^#[0-9a-f]{3,8}$/i.test(item.color.trim()) ? item.color.trim() : null;
  const contentHash = sha256(
    JSON.stringify([
      title,
      subject,
      kind,
      description,
      allDay,
      timing.startAt,
      timing.endAt,
      timing.startDate,
      timing.endDate,
      sourceColor,
    ]),
  );
  return {
    ok: true,
    event: {
      baseKey,
      sourceId,
      title,
      subject,
      kind,
      description,
      allDay,
      ...timing,
      sourceColor,
      contentHash,
      raw,
    },
  };
}

export interface KeyedSchoolEvent extends ParsedSchoolEvent {
  key: string;
}

/**
 * Final identities. An item repeated identically in one answer is a duplicate and counts once
 * (for items with an id: the same id twice). Different events sharing day, title and subject
 * (two tests of Storia on one day) are told apart by an ordinal in time order: "#2", "#3"…
 */
export function assignKeys(events: readonly ParsedSchoolEvent[]): {
  events: KeyedSchoolEvent[];
  duplicates: number;
} {
  const groups = new Map<string, ParsedSchoolEvent[]>();
  let duplicates = 0;
  for (const event of events) {
    const group = groups.get(event.baseKey) ?? [];
    const repeated = event.sourceId
      ? group.length > 0
      : group.some((other) => other.contentHash === event.contentHash);
    if (repeated) {
      duplicates += 1;
      continue;
    }
    group.push(event);
    groups.set(event.baseKey, group);
  }
  const keyed: KeyedSchoolEvent[] = [];
  for (const [baseKey, group] of groups) {
    const ordered = [...group].sort(
      (a, b) =>
        a.spanStart - b.spanStart ||
        a.spanEnd - b.spanEnd ||
        a.description.localeCompare(b.description) ||
        a.contentHash.localeCompare(b.contentHash),
    );
    ordered.forEach((event, index) => {
      keyed.push({ ...event, key: index === 0 ? baseKey : `${baseKey}#${String(index + 1)}` });
    });
  }
  return { events: keyed, duplicates };
}

// --- Answers --------------------------------------------------------------------------------

/**
 * JSON as the register sends it. Its agenda puts raw line breaks and tabs inside the
 * description strings, which `JSON.parse` refuses: control characters found inside a string are
 * escaped and the text parsed again. Throws a SyntaxError when it is not JSON even then.
 */
export function parseLenientJson(text: string): unknown {
  const clean = text.replace(/^\uFEFF/, '');
  try {
    return JSON.parse(clean) as unknown;
  } catch {
    return JSON.parse(escapeControlsInStrings(clean)) as unknown;
  }
}

function escapeControlsInStrings(text: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (const char of text) {
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      } else if (char < ' ') {
        out += `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`;
        continue;
      }
    } else if (char === '"') {
      inString = true;
    }
    out += char;
  }
  return out;
}
