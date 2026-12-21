/**
 * The hours of a school timetable: worked out from when lessons begin and how long each one
 * lasts, and a week of subjects read from pasted text.
 */
import { TIMETABLE_WEEKDAYS, type TimetableWeekday } from './timetable';

export interface LessonTimes {
  weekday: TimetableWeekday;
  start: string;
  end: string;
}

function toMinutes(time: string): number {
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  return hour * 60 + minute;
}

function toTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Start and end of the nth hour (0 = the first); null when it would run past midnight. */
export function lessonHour(
  dayStart: string,
  minutes: number,
  index: number,
): { start: string; end: string } | null {
  const start = toMinutes(dayStart) + index * minutes;
  const end = start + minutes;
  return end < 24 * 60 ? { start: toTime(start), end: toTime(end) } : null;
}

/** When lessons begin and how long one lasts, read from a timetable already filled in. */
export function lessonPattern(
  slots: readonly LessonTimes[],
): { start: string; minutes: number } | null {
  const first = [...slots].sort((a, b) => a.start.localeCompare(b.start))[0];
  if (!first) return null;
  const minutes = toMinutes(first.end) - toMinutes(first.start);
  return minutes > 0 ? { start: first.start, minutes } : null;
}

/**
 * Gives every lesson new hours, keeping its place in the day and the free hours (first ones
 * included). Null when a lesson would run past midnight.
 */
export function retimeLessons<T extends LessonTimes>(
  slots: readonly T[],
  dayStart: string,
  minutes: number,
): T[] | null {
  const pattern = lessonPattern(slots);
  if (!pattern) return [...slots];
  const result = new Map<T, T>();
  for (const weekday of TIMETABLE_WEEKDAYS) {
    let free = toMinutes(pattern.start);
    let index = 0;
    const day = slots
      .filter((slot) => slot.weekday === weekday)
      .sort((a, b) => a.start.localeCompare(b.start));
    for (const slot of day) {
      const start = toMinutes(slot.start);
      const length = Math.max(1, toMinutes(slot.end) - start);
      index += Math.max(0, Math.round((start - free) / length));
      const hour = lessonHour(dayStart, minutes, index);
      if (!hour) return null;
      result.set(slot, { ...slot, ...hour });
      index += 1;
      free = toMinutes(slot.end);
    }
  }
  return slots.map((slot) => result.get(slot) ?? slot);
}

export interface PastedDay {
  weekday: TimetableWeekday;
  /** One item per hour; null is a free hour. */
  hours: ({ title: string; location: string } | null)[];
}

const DAY_PREFIXES: readonly [string, TimetableWeekday][] = [
  ['lun', 'MO'],
  ['mar', 'TU'],
  ['mer', 'WE'],
  ['gio', 'TH'],
  ['ven', 'FR'],
];

/**
 * Reads one line per day, «Lunedì: Storia (Aula 1), Inglese, -»: hours in order, the room in
 * brackets, a dash for a free hour. Lines that are not like this come back in `unread`.
 */
export function parseTimetableText(text: string): { days: PastedDay[]; unread: string[] } {
  const days: PastedDay[] = [];
  const unread: string[] = [];
  for (const line of text.split(/\r?\n/u).map((item) => item.trim())) {
    if (line === '') continue;
    const match = /^(\p{L}+)\s*:\s*(.+)$/u.exec(line);
    const name = match?.[1]?.toLowerCase() ?? '';
    const weekday = DAY_PREFIXES.find(
      ([prefix]) => name === prefix || (name.startsWith(prefix) && /^\p{L}+d[iì]$/u.test(name)),
    )?.[1];
    if (!match || !weekday || days.some((day) => day.weekday === weekday)) {
      unread.push(line);
      continue;
    }
    const hours = (match[2] ?? '')
      .split(/[,;](?![^(]*\))/u)
      .map((item) => item.trim())
      .map((item) => {
        if (item === '' || /^[-–—]+$/u.test(item)) return null;
        const lesson = /^(.*?)\s*\(([^()]*)\)$/u.exec(item);
        return lesson?.[1]
          ? { title: lesson[1], location: (lesson[2] ?? '').trim() }
          : { title: item, location: '' };
      });
    days.push({ weekday, hours });
  }
  return { days, unread };
}
