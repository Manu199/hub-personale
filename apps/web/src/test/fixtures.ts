import { addDays, type Habit } from '@qg/shared';
import { romeToday } from '@/lib/rome-time';

/** A daily habit done on the 6 days before today, not yet today. */
export function habit(overrides: Partial<Habit> = {}): Habit {
  const today = romeToday();
  return {
    id: 1,
    name: 'Bere acqua',
    icon: '💧',
    color: '#3b82f6',
    frequency: 'daily',
    target: 1,
    weekdays: [1, 2, 3, 4, 5, 6, 7],
    sortOrder: 0,
    archived: false,
    createdAt: '2026-11-01T08:00:00.000Z',
    today: { date: today, count: 0, due: true, done: false },
    periodCount: 0,
    streak: 4,
    bestStreak: 9,
    consistency: 80,
    lastDays: Array.from({ length: 7 }, (_, index) => ({
      date: addDays(today, index - 6),
      count: index < 6 ? 1 : 0,
      due: true,
      done: index < 6,
    })),
    ...overrides,
  };
}
