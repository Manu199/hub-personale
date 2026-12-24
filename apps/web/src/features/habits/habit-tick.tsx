import { Check, Minus, Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import type { Habit } from '@qg/shared';
import { QGRing } from '@/components/qg-progress';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';
import { qgConfetti } from '@/lib/qg-motion';
import { readableOn } from '@/lib/readable-on';
import { cn } from '@/lib/utils';
import { useSetHabitCount } from './api';
import { goalReached } from './goal-reached';

/**
 * Today's tick: a check for once-a-day habits, a ring to tap for the others (past the goal it
 * turns gold and counts the extra). Weekly habits count the times done today; their progress is
 * the week's total.
 */
export function HabitTick({ habit }: { habit: Habit }) {
  const setCount = useSetHabitCount();
  const button = useRef<HTMLButtonElement>(null);
  const [taps, setTaps] = useState(0);
  // The new count shows at once; if saving fails the old one comes back with a message.
  const count = setCount.isPending ? setCount.variables.count : habit.today.count;
  const change = (next: number) => {
    setCount.mutate(
      { id: habit.id, date: habit.today.date, count: next },
      {
        onSuccess: (saved) => {
          if (button.current && goalReached(habit, saved)) qgConfetti(button.current);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  if (habit.frequency === 'daily' && habit.target === 1) {
    return (
      <button
        ref={button}
        type="button"
        aria-pressed={count > 0}
        aria-label={
          count > 0 ? `Togli il segno a «${habit.name}»` : `Segna «${habit.name}» come fatta`
        }
        disabled={setCount.isPending}
        onClick={() => change(count > 0 ? 0 : 1)}
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
          'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ',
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

  const progress =
    habit.frequency === 'weekly' ? habit.periodCount + count - habit.today.count : count;
  return (
    <div className="flex shrink-0 items-center gap-2 pr-1">
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Togli una volta a «${habit.name}»`}
        disabled={count === 0 || setCount.isPending}
        onClick={() => change(count - 1)}
      >
        <Minus aria-hidden />
      </Button>
      <span className="sr-only" role="status">
        {`${String(progress)} su ${String(habit.target)} ${habit.frequency === 'weekly' ? 'questa settimana' : 'oggi'}`}
      </span>
      <button
        ref={button}
        type="button"
        aria-label={`Aggiungi una volta a «${habit.name}»`}
        disabled={count >= 99 || setCount.isPending}
        onClick={() => {
          setTaps(taps + 1);
          change(count + 1);
        }}
        className="qg-tap relative my-1.5 rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-8 focus-visible:ring-offset-card focus-visible:outline-none"
      >
        <QGRing done={progress} goal={habit.target} taps={taps} size={52}>
          {progress}/{habit.target}
        </QGRing>
        <span className="absolute -right-1 -bottom-1 flex size-4.5 items-center justify-center rounded-full border bg-card text-muted-foreground">
          <Plus className="size-3" aria-hidden />
        </span>
      </button>
    </div>
  );
}
