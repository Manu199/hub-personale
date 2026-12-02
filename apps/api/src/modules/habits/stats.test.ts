import { describe, expect, it } from 'vitest';
import {
  ALL_WEEKDAYS_MASK,
  computeHabit,
  maskToWeekdays,
  weekdaysToMask,
  type HabitRule,
} from './stats';

// Wednesday 2 December 2026.
const TODAY = '2026-12-02';

function logs(entries: Record<string, number>): Map<string, number> {
  return new Map(Object.entries(entries));
}

describe('weekday masks', () => {
  it('round-trips ISO weekdays', () => {
    expect(weekdaysToMask([1, 3, 5])).toBe(0b10101);
    expect(maskToWeekdays(0b10101)).toEqual([1, 3, 5]);
    expect(maskToWeekdays(ALL_WEEKDAYS_MASK)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});

describe('daily habits', () => {
  const everyDay: HabitRule = {
    frequency: 'daily',
    target: 1,
    weekdays: ALL_WEEKDAYS_MASK,
    since: '2026-11-20',
  };

  it('does not break the streak while today is still open', () => {
    const result = computeHabit(
      everyDay,
      logs({ '2026-11-29': 1, '2026-11-30': 1, '2026-12-01': 1 }),
      TODAY,
    );
    expect(result.streak).toBe(3);
    expect(result.today).toEqual({ date: TODAY, count: 0, due: true, done: false });
    // 1-2 Dec... the window starts on the creation day: 12 due days before today, 3 done.
    expect(result.consistency).toBe(Math.round((3 / 12) * 100));
  });

  it('counts today once done and finds the best streak', () => {
    const result = computeHabit(
      everyDay,
      logs({
        '2026-11-20': 1,
        '2026-11-21': 1,
        '2026-11-22': 1,
        '2026-11-23': 1,
        '2026-11-25': 1,
        '2026-12-01': 1,
        '2026-12-02': 1,
      }),
      TODAY,
    );
    expect(result.streak).toBe(2);
    expect(result.bestStreak).toBe(4);
    expect(result.lastDays.map((day) => day.done)).toEqual([
      false,
      false,
      false,
      false,
      false,
      true,
      true,
    ]);
  });

  it('skips the days the habit is not due and needs the target count', () => {
    // Monday, Wednesday, Friday, twice a day.
    const rule: HabitRule = {
      frequency: 'daily',
      target: 2,
      weekdays: weekdaysToMask([1, 3, 5]),
      since: '2026-11-16',
    };
    const result = computeHabit(
      rule,
      logs({
        '2026-11-23': 2,
        '2026-11-25': 2,
        '2026-11-27': 3,
        '2026-11-28': 5,
        '2026-11-30': 2,
        '2026-12-02': 1,
      }),
      TODAY,
    );
    // Today has 1 of 2: still open. Mon 30, Fri 27, Wed 25, Mon 23 done; Fri 20 not.
    expect(result.streak).toBe(4);
    expect(result.today).toMatchObject({ count: 1, due: true, done: false });
    expect(result.lastDays.find((day) => day.date === '2026-11-28')).toMatchObject({
      due: false,
      done: true,
    });
  });

  it('has no consistency before the first due day', () => {
    const rule: HabitRule = { ...everyDay, since: TODAY };
    expect(computeHabit(rule, logs({}), TODAY).consistency).toBeNull();
    expect(computeHabit(rule, logs({ [TODAY]: 1 }), TODAY).consistency).toBe(100);
  });
});

describe('weekly habits', () => {
  // Three times a week (Monday-Sunday weeks).
  const rule: HabitRule = {
    frequency: 'weekly',
    target: 3,
    weekdays: ALL_WEEKDAYS_MASK,
    since: '2026-11-09',
  };

  it('counts weeks reaching the target, the current one only once reached', () => {
    const history = logs({
      // Week of 9 Nov: 2 → missed.
      '2026-11-10': 1,
      '2026-11-12': 1,
      // Week of 16 Nov: 3 → done.
      '2026-11-16': 1,
      '2026-11-18': 1,
      '2026-11-20': 1,
      // Week of 23 Nov: 4 → done.
      '2026-11-23': 2,
      '2026-11-26': 2,
      // This week: 1 so far.
      '2026-12-01': 1,
    });
    const open = computeHabit(rule, history, TODAY);
    expect(open.periodCount).toBe(1);
    expect(open.streak).toBe(2);
    expect(open.bestStreak).toBe(2);
    expect(open.consistency).toBe(Math.round((2 / 3) * 100));
    // A day counts as "done" for the heatmap as soon as something was logged.
    expect(open.today).toEqual({ date: TODAY, count: 0, due: true, done: false });

    history.set('2026-12-02', 2);
    const reached = computeHabit(rule, history, TODAY);
    expect(reached.periodCount).toBe(3);
    expect(reached.streak).toBe(3);
    expect(reached.bestStreak).toBe(3);
    expect(reached.consistency).toBe(75);
  });
});
