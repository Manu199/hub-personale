import { toRomeInputValue } from '@/lib/rome-time';

export interface MonthDay {
  /** "2026-12-21". */
  date: string;
  /** False for the days of the previous and next month that fill the first and last week. */
  inMonth: boolean;
}

function toDate(date: string): Date {
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function fromDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/** "2026-12-31" + 1 → "2027-01-01" (calendar dates, no time zone involved). */
export function addDays(date: string, days: number): string {
  const value = toDate(date);
  value.setUTCDate(value.getUTCDate() + days);
  return fromDate(value);
}

/** "2026-12" + 1 → "2027-01". */
export function shiftMonth(month: string, delta: number): string {
  const value = toDate(`${month}-01`);
  value.setUTCMonth(value.getUTCMonth() + delta);
  return fromDate(value).slice(0, 7);
}

/** The weeks (Monday first) that cover a month ("2026-12"), padded with the nearby days. */
export function monthGrid(month: string): MonthDay[][] {
  const first = `${month}-01`;
  // getUTCDay: 0 = Sunday … 6 = Saturday; Monday-first offset.
  const offset = (toDate(first).getUTCDay() + 6) % 7;
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const weeks: MonthDay[][] = [];
  let day = addDays(first, -offset);
  while (day <= last) {
    const week: MonthDay[] = [];
    for (let i = 0; i < 7; i += 1) {
      week.push({ date: day, inMonth: day.startsWith(month) });
      day = addDays(day, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

/** Longest stretch marked for one item: a very long event does not fill every month forever. */
const MAX_DAYS = 62;

/**
 * The Italian dates an event touches: all-day ones from start to end (exclusive), timed ones
 * from the day they start to the day they end (an event ending at midnight stays on its day).
 */
export function daysCovered(item: { allDay: boolean; start: string; end: string }): string[] {
  const startDate = item.allDay
    ? item.start.slice(0, 10)
    : toRomeInputValue(item.start).slice(0, 10);
  let lastDate: string;
  if (item.allDay) {
    lastDate = addDays(item.end.slice(0, 10), -1);
  } else {
    const endMs = Date.parse(item.end);
    const startMs = Date.parse(item.start);
    lastDate = endMs > startMs ? toRomeInputValue(new Date(endMs - 1)).slice(0, 10) : startDate;
  }
  const days = [startDate];
  let day = startDate;
  while (day < lastDate && days.length < MAX_DAYS) {
    day = addDays(day, 1);
    days.push(day);
  }
  return days;
}

export interface DayMarks {
  count: number;
  /** Distinct colours, in the order met (the widget shows the first three). */
  colors: string[];
}

/** Count and colours of the items of each date. */
export function markDays(
  items: readonly { allDay: boolean; start: string; end: string; color: string }[],
): Map<string, DayMarks> {
  const marks = new Map<string, DayMarks>();
  for (const item of items) {
    for (const date of daysCovered(item)) {
      const mark = marks.get(date) ?? { count: 0, colors: [] };
      mark.count += 1;
      if (!mark.colors.includes(item.color)) mark.colors.push(item.color);
      marks.set(date, mark);
    }
  }
  return marks;
}
