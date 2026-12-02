import {
  addDays,
  HABIT_CONSISTENCY_DAYS,
  HABIT_CONSISTENCY_WEEKS,
  isoWeekday,
  weekStart,
  type HabitDay,
  type HabitFrequency,
} from '@qg/shared';

export interface HabitRule {
  frequency: HabitFrequency;
  target: number;
  /** Bit mask of ISO weekdays (bit 0 = Monday). */
  weekdays: number;
  /** First day the habit counts (creation day, or the earliest logged day if before). */
  since: string;
}

export interface HabitComputed {
  today: HabitDay;
  periodCount: number;
  streak: number;
  bestStreak: number;
  consistency: number | null;
  lastDays: HabitDay[];
}

export const ALL_WEEKDAYS_MASK = 0b111_1111;

export function weekdaysToMask(days: readonly number[]): number {
  return days.reduce((mask, day) => mask | (1 << (day - 1)), 0);
}

export function maskToWeekdays(mask: number): number[] {
  return [1, 2, 3, 4, 5, 6, 7].filter((day) => (mask & (1 << (day - 1))) !== 0);
}

/** Due that day: daily habits on their weekdays, weekly habits every day (any day counts). */
export function isDue(rule: HabitRule, date: string): boolean {
  if (date < rule.since) return false;
  if (rule.frequency === 'weekly') return true;
  return (rule.weekdays & (1 << (isoWeekday(date) - 1))) !== 0;
}

export function habitDay(
  rule: HabitRule,
  logs: ReadonlyMap<string, number>,
  date: string,
): HabitDay {
  const count = logs.get(date) ?? 0;
  const due = isDue(rule, date);
  // Weekly habits: a single day is "done" when something was logged; the target is per week.
  const done = rule.frequency === 'weekly' ? count > 0 : count >= rule.target;
  return { date, count, due, done };
}

function weekCount(logs: ReadonlyMap<string, number>, monday: string): number {
  let total = 0;
  for (let offset = 0; offset < 7; offset += 1) total += logs.get(addDays(monday, offset)) ?? 0;
  return total;
}

/**
 * Streaks, consistency and recent days of one habit. "Today" never breaks a streak: until the
 * day (or week) is over, not having done it yet is not a failure.
 */
export function computeHabit(
  rule: HabitRule,
  logs: ReadonlyMap<string, number>,
  today: string,
): HabitComputed {
  const lastDays = Array.from({ length: 7 }, (_, index) =>
    habitDay(rule, logs, addDays(today, index - 6)),
  );
  const todayDay = habitDay(rule, logs, today);
  return rule.frequency === 'daily'
    ? { today: todayDay, periodCount: todayDay.count, lastDays, ...dailyStats(rule, logs, today) }
    : {
        today: todayDay,
        periodCount: weekCount(logs, weekStart(today)),
        lastDays,
        ...weeklyStats(rule, logs, today),
      };
}

function dailyStats(rule: HabitRule, logs: ReadonlyMap<string, number>, today: string) {
  const met = (date: string) => (logs.get(date) ?? 0) >= rule.target;

  // Current streak: walk back over due days, skipping today while it is still open.
  let streak = 0;
  for (let date = today; date >= rule.since; date = addDays(date, -1)) {
    if (!isDue(rule, date)) continue;
    if (met(date)) streak += 1;
    else if (date !== today) break;
  }

  // Best streak: one pass from the first day.
  let best = 0;
  let run = 0;
  for (let date = rule.since; date <= today; date = addDays(date, 1)) {
    if (!isDue(rule, date)) continue;
    if (met(date)) {
      run += 1;
      best = Math.max(best, run);
    } else if (date !== today) {
      run = 0;
    }
  }

  // Consistency over the last 30 days (today only once it is done).
  let dueDays = 0;
  let doneDays = 0;
  const windowStart = addDays(today, 1 - HABIT_CONSISTENCY_DAYS);
  for (let date = windowStart; date <= today; date = addDays(date, 1)) {
    if (!isDue(rule, date)) continue;
    if (date === today && !met(date)) continue;
    dueDays += 1;
    if (met(date)) doneDays += 1;
  }
  return {
    streak,
    bestStreak: best,
    consistency: dueDays === 0 ? null : Math.round((doneDays / dueDays) * 100),
  };
}

function weeklyStats(rule: HabitRule, logs: ReadonlyMap<string, number>, today: string) {
  const currentWeek = weekStart(today);
  const firstWeek = weekStart(rule.since);
  const met = (monday: string) => weekCount(logs, monday) >= rule.target;

  let streak = 0;
  for (let monday = currentWeek; monday >= firstWeek; monday = addDays(monday, -7)) {
    if (met(monday)) streak += 1;
    else if (monday !== currentWeek) break;
  }

  let best = 0;
  let run = 0;
  for (let monday = firstWeek; monday <= currentWeek; monday = addDays(monday, 7)) {
    if (met(monday)) {
      run += 1;
      best = Math.max(best, run);
    } else if (monday !== currentWeek) {
      run = 0;
    }
  }

  let weeks = 0;
  let doneWeeks = 0;
  const windowStart = addDays(currentWeek, -7 * (HABIT_CONSISTENCY_WEEKS - 1));
  for (let monday = windowStart; monday <= currentWeek; monday = addDays(monday, 7)) {
    if (monday < firstWeek) continue;
    if (monday === currentWeek && !met(monday)) continue;
    weeks += 1;
    if (met(monday)) doneWeeks += 1;
  }
  return {
    streak,
    bestStreak: best,
    consistency: weeks === 0 ? null : Math.round((doneWeeks / weeks) * 100),
  };
}
