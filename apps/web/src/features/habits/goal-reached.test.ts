import { describe, expect, it } from 'vitest';
import { goalReached } from './goal-reached';

const habit = {
  frequency: 'daily',
  target: 1,
  periodCount: 0,
  streak: 6,
  bestStreak: 6,
} as const;

describe('goalReached', () => {
  it('celebrates a new record streak at a milestone only', () => {
    expect(goalReached(habit, { ...habit, streak: 7, bestStreak: 7 })).toBe(true);
    expect(goalReached(habit, { ...habit, streak: 8, bestStreak: 8 })).toBe(false);
    // Seven days again, but the record is older and longer.
    const old = { ...habit, bestStreak: 20 };
    expect(goalReached(old, { ...old, streak: 7 })).toBe(false);
  });

  it('celebrates the week’s target once, not every time after it', () => {
    const weekly = { ...habit, frequency: 'weekly', target: 3, streak: 0, bestStreak: 2 } as const;
    const at = (periodCount: number) => ({ ...weekly, periodCount });
    expect(goalReached(at(1), at(2))).toBe(false);
    expect(goalReached(at(2), at(3))).toBe(true);
    expect(goalReached(at(3), at(4))).toBe(false);
    expect(goalReached(at(4), at(3))).toBe(false);
  });
});
