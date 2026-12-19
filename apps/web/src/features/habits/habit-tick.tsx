import { Check, Minus, Plus } from 'lucide-react';
import { toast } from 'sonner';
import type { Habit } from '@qg/shared';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';
import { readableOn } from '@/lib/readable-on';
import { cn } from '@/lib/utils';
import { useSetHabitCount } from './api';

/**
 * Today's tick: a check for once-a-day habits, a counter for the others. Weekly habits count
 * the times done today; their progress is the week's total.
 */
export function HabitTick({ habit }: { habit: Habit }) {
  const setCount = useSetHabitCount();
  const { count } = habit.today;
  const change = (next: number) => {
    setCount.mutate(
      { id: habit.id, date: habit.today.date, count: next },
      { onError: (error) => toast.error(errorMessage(error)) },
    );
  };
  const progress = habit.frequency === 'weekly' ? habit.periodCount : count;
  const reached = progress >= habit.target;

  if (habit.frequency === 'daily' && habit.target === 1) {
    return (
      <button
        type="button"
        aria-pressed={count > 0}
        aria-label={
          count > 0 ? `Togli il segno a «${habit.name}»` : `Segna «${habit.name}» come fatta`
        }
        disabled={setCount.isPending}
        onClick={() => change(count > 0 ? 0 : 1)}
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
          'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60',
          count === 0 && 'text-transparent hover:text-muted-foreground',
        )}
        style={{
          borderColor: habit.color,
          backgroundColor: count > 0 ? habit.color : 'transparent',
          ...(count > 0 ? { color: readableOn(habit.color) } : {}),
        }}
      >
        <Check className="size-5" aria-hidden />
      </button>
    );
  }

  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Togli una volta a «${habit.name}»`}
        disabled={count === 0 || setCount.isPending}
        onClick={() => change(count - 1)}
      >
        <Minus aria-hidden />
      </Button>
      <span
        className={cn(
          'min-w-12 text-center text-sm font-semibold qg-num',
          reached && 'text-success',
        )}
        aria-label={`${String(progress)} su ${String(habit.target)}${habit.frequency === 'weekly' ? ' questa settimana' : ' oggi'}`}
      >
        {progress}/{habit.target}
      </span>
      <button
        type="button"
        aria-label={`Aggiungi una volta a «${habit.name}»`}
        disabled={count >= 99 || setCount.isPending}
        onClick={() => change(count + 1)}
        className="flex size-10 items-center justify-center rounded-full transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
        style={{ backgroundColor: habit.color, color: readableOn(habit.color) }}
      >
        <Plus className="size-5" aria-hidden />
      </button>
    </div>
  );
}
