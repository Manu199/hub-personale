import type { Habit } from '@qg/shared';

type Progress = Pick<Habit, 'frequency' | 'target' | 'periodCount' | 'streak' | 'bestStreak'>;

/** Streaks worth a party, when they are also a new record. */
const MILESTONES = new Set([7, 14, 30, 50, 100, 200, 365]);

/** Confetti are only for goals: the week's target just reached, or a record streak. */
export function goalReached(before: Progress, after: Progress): boolean {
  const week =
    after.frequency === 'weekly' &&
    before.periodCount < after.target &&
    after.periodCount >= after.target;
  return week || (after.bestStreak > before.bestStreak && MILESTONES.has(after.bestStreak));
}
