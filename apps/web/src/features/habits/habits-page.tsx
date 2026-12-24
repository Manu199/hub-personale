import { CardsSkeleton } from '@/components/skeletons';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  CalendarRange,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { WEEKDAY_SHORT_LABELS, isoWeekday, type Habit, type HabitDay } from '@qg/shared';
import { QueryState } from '@/components/query-state';
import { SortableList } from '@/components/sortable-list';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { formatCalendarDate } from '@/lib/format';
import { moved } from '@/lib/moved';
import { QGSwipeRow } from '@/components/qg-rows';
import { deleteWithUndo, offerUndo, usePendingDeletes } from '@/lib/undo';
import { QGExpand } from '@/components/qg-expand';
import { QGFlame } from '@/components/qg-progress';
import { cn } from '@/lib/utils';
import {
  useDeleteHabit,
  useHabitHistory,
  useHabits,
  useReorderHabits,
  useSetHabitCount,
  useUpdateHabit,
} from './api';
import { HabitDialog } from './habit-dialog';
import { HabitHeatmap } from './habit-heatmap';
import { describeHabit } from './describe-habit';
import { HabitTick } from './habit-tick';

export function HabitsPage() {
  const habits = useHabits(false);
  const [showArchived, setShowArchived] = useState(false);
  const archived = useHabits(true);
  const reorder = useReorderHabits();
  const deleting = usePendingDeletes();
  const [editing, setEditing] = useState<Habit | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const openEditor = (habit: Habit | null) => {
    setEditing(habit);
    setDialogOpen(true);
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="qg-display">Abitudini</h1>
          <p className="text-sm text-muted-foreground">La serie si allunga finché non salti.</p>
        </div>
        <Button onClick={() => openEditor(null)}>
          <Plus aria-hidden />
          Nuova abitudine
        </Button>
      </header>

      <QueryState
        query={habits}
        label="le abitudini"
        skeleton={<CardsSkeleton cards={2} lines={3} />}
      >
        {(list) =>
          list.length === 0 ? (
            <Card className="items-center gap-2 border-dashed py-10 text-center">
              <p className="font-medium">Nessuna abitudine</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Crea la prima: bere acqua, leggere 20 pagine, allenarti tre volte a settimana…
              </p>
            </Card>
          ) : (
            <SortableList
              items={list}
              getId={(habit) => habit.id}
              onReorder={(next) => reorder.mutateAsync(next.map((habit) => habit.id))}
              className="space-y-3"
              aria-label="Abitudini attive"
              closed={(habit) => deleting.has(`habit:${String(habit.id)}`)}
              cards
              hint
            >
              {(habit, index) => (
                <HabitCard
                  habit={habit}
                  ids={list.map((item) => item.id)}
                  index={index}
                  onEdit={() => openEditor(habit)}
                />
              )}
            </SortableList>
          )
        }
      </QueryState>

      <section className="space-y-3">
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={showArchived}
          onClick={() => setShowArchived((value) => !value)}
        >
          <Archive aria-hidden />
          {showArchived ? 'Nascondi le archiviate' : 'Mostra le archiviate'}
          {archived.data && archived.data.length > 0 && ` (${String(archived.data.length)})`}
        </Button>
        {showArchived && (
          <QueryState query={archived} label="le abitudini archiviate">
            {(list) =>
              list.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nessuna abitudine archiviata.</p>
              ) : (
                <ul className="space-y-2" aria-label="Abitudini archiviate">
                  {list.map((habit) => (
                    <ArchivedRow key={habit.id} habit={habit} />
                  ))}
                </ul>
              )
            }
          </QueryState>
        )}
      </section>

      <HabitDialog habit={editing} open={dialogOpen} onOpenChange={setDialogOpen} />
    </div>
  );
}

function HabitCard({
  habit,
  ids,
  index,
  onEdit,
}: {
  habit: Habit;
  ids: number[];
  index: number;
  onEdit: () => void;
}) {
  const [showHistory, setShowHistory] = useState(false);
  const history = useHabitHistory(habit.id, showHistory);
  const update = useUpdateHabit();
  const remove = useDeleteHabit();
  const reorder = useReorderHabits();

  const move = (delta: number) => {
    reorder.mutate(moved(ids, index, delta), {
      onError: (error) => toast.error(errorMessage(error)),
    });
  };
  const setArchived = (archived: boolean) =>
    update.mutateAsync({ id: habit.id, input: { ...habitInput(habit), archived } });
  const archive = async () => {
    try {
      await setArchived(true);
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    }
    return offerUndo(`«${habit.name}» archiviata.`, () => setArchived(false));
  };

  return (
    <QGSwipeRow
      label="Archivia"
      icon={<Archive className="size-5" aria-hidden />}
      // Its history is not lost: deleting stays in the menu.
      onAction={archive}
    >
      <Card className="gap-3 p-4">
        <div className="flex items-center gap-3">
          <span
            className="flex size-11 shrink-0 items-center justify-center rounded-xl text-2xl"
            style={{ backgroundColor: `${habit.color}22` }}
            aria-hidden
          >
            {habit.icon}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-medium">{habit.name}</h2>
            <p className="text-xs text-muted-foreground">{describeHabit(habit)}</p>
          </div>
          {habit.today.due || habit.frequency === 'weekly' ? (
            <HabitTick habit={habit} />
          ) : (
            <span className="text-xs text-muted-foreground">Oggi riposo</span>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={`Azioni per «${habit.name}»`}>
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onEdit}>
                <Pencil aria-hidden />
                Modifica
              </DropdownMenuItem>
              <DropdownMenuItem disabled={index === 0} onSelect={() => move(-1)}>
                <ArrowUp aria-hidden />
                Sposta su
              </DropdownMenuItem>
              <DropdownMenuItem disabled={index === ids.length - 1} onSelect={() => move(1)}>
                <ArrowDown aria-hidden />
                Sposta giù
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void archive().catch(() => undefined)}>
                <Archive aria-hidden />
                Archivia
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() =>
                  void deleteWithUndo(
                    `habit:${String(habit.id)}`,
                    `«${habit.name}» eliminata.`,
                    () => remove.mutateAsync(habit.id),
                  )
                }
              >
                <Trash2 aria-hidden />
                Elimina
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <WeekStrip habit={habit} />
          <dl className="flex gap-4 text-sm">
            <div className="flex items-center gap-1" title="Serie attuale">
              <dt className="sr-only">Serie attuale</dt>
              <QGFlame alive={habit.streak > 0} />
              <dd className="font-semibold qg-num">
                {habit.streak} {habit.frequency === 'weekly' ? 'sett.' : 'g'}
              </dd>
            </div>
            <div>
              <dt className="inline text-muted-foreground">Record </dt>
              <dd className="inline font-medium qg-num">{habit.bestStreak}</dd>
            </div>
            <div>
              <dt className="inline text-muted-foreground">Costanza </dt>
              <dd className="inline font-medium qg-num">
                {habit.consistency === null ? '—' : `${String(habit.consistency)}%`}
              </dd>
            </div>
          </dl>
        </div>

        <QGExpand
          plain
          className="text-sm"
          onOpenChange={setShowHistory}
          summary={
            <>
              <CalendarRange className="size-4" aria-hidden />
              Storico dell’anno
            </>
          }
        >
          <QueryState
            query={history}
            label="lo storico"
            skeleton={<Skeleton className="h-28 w-full" />}
          >
            {(data) => <HabitHeatmap days={data.days} color={habit.color} name={habit.name} />}
          </QueryState>
        </QGExpand>
      </Card>
    </QGSwipeRow>
  );
}

/** The fields the update endpoint needs besides `archived`. */
function habitInput(habit: Habit) {
  return {
    name: habit.name,
    icon: habit.icon,
    color: habit.color,
    frequency: habit.frequency,
    target: habit.target,
    weekdays: habit.weekdays,
  };
}

/** The last 7 days: tap a past day to mark it done (or clear it) if you forgot. */
function WeekStrip({ habit }: { habit: Habit }) {
  const setCount = useSetHabitCount();
  const toggle = (day: HabitDay) => {
    const count = day.count > 0 ? 0 : habit.frequency === 'daily' ? habit.target : 1;
    setCount.mutate(
      { id: habit.id, date: day.date, count },
      { onError: (error) => toast.error(errorMessage(error)) },
    );
  };
  return (
    <ol className="flex gap-1" aria-label="Ultimi 7 giorni">
      {habit.lastDays.map((day) => {
        const label = WEEKDAY_SHORT_LABELS[isoWeekday(day.date) - 1] ?? '';
        const state = day.done
          ? 'fatta'
          : day.count > 0
            ? `${String(day.count)} volte`
            : day.due
              ? 'non fatta'
              : 'non prevista';
        return (
          <li key={day.date}>
            <button
              type="button"
              disabled={setCount.isPending}
              onClick={() => toggle(day)}
              aria-label={`${formatCalendarDate(day.date)}: ${state}`}
              className="flex w-9 flex-col items-center gap-1 rounded-md py-1 text-xs text-muted-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {label.slice(0, 1)}
              <span
                className={cn(
                  'size-5 rounded-full border-2',
                  !day.due && !day.done && 'border-dashed opacity-40',
                )}
                style={{
                  borderColor: habit.color,
                  backgroundColor: day.done
                    ? habit.color
                    : day.count > 0
                      ? `${habit.color}66`
                      : 'transparent',
                }}
              />
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function ArchivedRow({ habit }: { habit: Habit }) {
  const update = useUpdateHabit();
  return (
    <li className="flex items-center gap-3 rounded-lg border bg-card px-3 py-2">
      <span className="text-xl" aria-hidden>
        {habit.icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{habit.name}</span>
      <Button
        variant="outline"
        size="sm"
        disabled={update.isPending}
        onClick={() =>
          update.mutate(
            { id: habit.id, input: { ...habitInput(habit), archived: false } },
            {
              onSuccess: () => toast.success(`«${habit.name}» è di nuovo attiva.`),
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      >
        <ArchiveRestore aria-hidden />
        Riattiva
      </Button>
    </li>
  );
}
