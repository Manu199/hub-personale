import { WEEKDAY_SHORT_LABELS, type Habit } from '@qg/shared';

/** "Ogni giorno", "3 volte a settimana", "Lun, Mer, Ven · 2 volte". */
export function describeHabit(habit: Habit): string {
  const times = (n: number) => (n === 1 ? 'una volta' : `${String(n)} volte`);
  if (habit.frequency === 'weekly') return `${times(habit.target)} a settimana`;
  const days =
    habit.weekdays.length === 7
      ? 'Ogni giorno'
      : habit.weekdays.map((day) => WEEKDAY_SHORT_LABELS[day - 1]).join(', ');
  return habit.target === 1 ? days : `${days} · ${times(habit.target)}`;
}
