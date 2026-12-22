import { ArrowDown, ArrowUp, CalendarDays, Flag, MoreHorizontal, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { TASK_PRIORITY_LABELS, type Task } from '@qg/shared';
import { QueryState } from '@/components/query-state';
import { Badge } from '@/components/ui/badge';
import { SortHint, SortableList } from '@/components/sortable-list';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { addDaysToDate } from '@/features/calendar/event-form';
import { errorMessage } from '@/lib/api';
import { formatCalendarDate, formatDateTime, formatTime } from '@/lib/format';
import { romeToday, toRomeInputValue } from '@/lib/rome-time';
import { useNow } from '@/lib/use-now';
import { AnimatedItem, AnimatedList, SelectionIndicator } from '@/lib/motion';
import { moved } from '@/lib/moved';
import { cn } from '@/lib/utils';
import { useCompleteTask, useCreateTask, useReorderTasks, useTaskProjects, useTasks } from './api';
import { TaskDialog } from './task-dialog';
import { QGEmpty, QGSaving } from '@/components/qg-motion';

const ALL_PROJECTS = '__all__';
const PRIORITY_COLORS = ['', 'text-primary', 'text-warning', 'text-destructive'];

/** The local day a task is due on ("" if it has no due date). */
function dueDay(task: Pick<Task, 'dueDate' | 'dueAt'>): string {
  if (task.dueAt) return toRomeInputValue(task.dueAt).slice(0, 10);
  return task.dueDate ?? '';
}

type Group = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'undated';
const GROUP_LABELS: Record<Group, string> = {
  overdue: 'In ritardo',
  today: 'Oggi',
  tomorrow: 'Domani',
  week: 'Prossimi 7 giorni',
  later: 'Più avanti',
  undated: 'Senza scadenza',
};

function groupOf(task: Task, today: string, now: number): Group {
  const day = dueDay(task);
  if (day === '') return 'undated';
  if (task.dueAt ? Date.parse(task.dueAt) < now : day < today) return 'overdue';
  if (day === today) return 'today';
  if (day === addDaysToDate(today, 1)) return 'tomorrow';
  if (day <= addDaysToDate(today, 7)) return 'week';
  return 'later';
}

export function TasksPage() {
  const [status, setStatus] = useState<'open' | 'done'>('open');
  const [project, setProject] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ uid?: string } | null>(null);
  const tasks = useTasks(status, project);
  const projects = useTaskProjects();

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="qg-display">Attività</h1>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="icon" aria-label="Apri il calendario">
            <Link to="/calendario">
              <CalendarDays aria-hidden />
            </Link>
          </Button>
          <Button onClick={() => setEditing({})}>
            <Plus aria-hidden />
            Nuova
          </Button>
        </div>
      </header>

      <QuickAdd project={project} />

      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Stato" className="flex gap-1 rounded-lg bg-muted p-1">
          {(['open', 'done'] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={status === value}
              onClick={() => setStatus(value)}
              className={cn(
                'qg-tap relative isolate rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                status === value
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {status === value && (
                <SelectionIndicator
                  layoutId="task-status-tab"
                  className="rounded-md bg-card shadow-sm dark:bg-background"
                />
              )}
              {value === 'open' ? 'Da fare' : 'Completate'}
            </button>
          ))}
        </div>
        {(projects.data?.length ?? 0) > 0 && (
          <Select
            value={project ?? ALL_PROJECTS}
            onValueChange={(value) => setProject(value === ALL_PROJECTS ? null : value)}
          >
            <SelectTrigger aria-label="Progetto" className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_PROJECTS}>Tutti i progetti</SelectItem>
              {projects.data?.map((item) => (
                <SelectItem key={item.name} value={item.name}>
                  {item.name}
                  {item.open > 0 && (
                    <span className="text-muted-foreground"> ({String(item.open)})</span>
                  )}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      <QueryState query={tasks} label="le attività">
        {(list) =>
          list.length === 0 ? (
            <QGEmpty className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">
              <p>
                {status === 'open' ? 'Niente da fare. Goditela!' : 'Nessuna attività completata.'}
              </p>
            </QGEmpty>
          ) : status === 'done' ? (
            <TaskList tasks={list} onOpen={(uid) => setEditing({ uid })} />
          ) : (
            <GroupedTasks tasks={list} onOpen={(uid) => setEditing({ uid })} />
          )
        }
      </QueryState>

      {editing && <TaskDialog {...editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function GroupedTasks({ tasks, onOpen }: { tasks: Task[]; onOpen: (uid: string) => void }) {
  const current = useNow();
  const today = romeToday(current);
  const now = current.getTime();
  const groups = new Map<Group, Task[]>();
  for (const task of tasks) {
    const group = groupOf(task, today, now);
    groups.set(group, [...(groups.get(group) ?? []), task]);
  }
  return (
    <div className="space-y-5">
      {(Object.keys(GROUP_LABELS) as Group[])
        .filter((group) => groups.has(group))
        .map((group) => (
          <section key={group} aria-labelledby={`group-${group}`} className="space-y-2">
            <h2
              id={`group-${group}`}
              className={cn(
                'text-sm font-semibold',
                group === 'overdue' ? 'text-destructive' : 'text-muted-foreground',
              )}
            >
              {GROUP_LABELS[group]}
            </h2>
            <SortableTasks tasks={groups.get(group) ?? []} onOpen={onOpen} />
          </section>
        ))}
      {[...groups.values()].some((list) => list.length > 1) && <SortHint />}
    </div>
  );
}

/** One group: its rows can be dragged (the day of a task changes in its own window). */
function SortableTasks({ tasks, onOpen }: { tasks: Task[]; onOpen: (uid: string) => void }) {
  const reorder = useReorderTasks();
  const uids = tasks.map((task) => task.uid);
  return (
    <SortableList
      items={tasks}
      getId={(task) => task.uid}
      onReorder={(next) => reorder.mutateAsync(next.map((task) => task.uid))}
      className="divide-y rounded-xl border bg-card"
    >
      {(task, index) => (
        <TaskRow
          task={task}
          onOpen={onOpen}
          move={{
            up: index > 0,
            down: index < tasks.length - 1,
            by: (delta) =>
              reorder.mutate(moved(uids, uids.indexOf(task.uid), delta), {
                onError: (error) => toast.error(errorMessage(error)),
              }),
          }}
        />
      )}
    </SortableList>
  );
}

/** Completed tasks: always the most recent first. */
function TaskList({ tasks, onOpen }: { tasks: Task[]; onOpen: (uid: string) => void }) {
  return (
    <ul className="divide-y rounded-xl border bg-card">
      <AnimatedList>
        {tasks.map((task) => (
          <AnimatedItem key={task.uid}>
            <TaskRow task={task} onOpen={onOpen} />
          </AnimatedItem>
        ))}
      </AnimatedList>
    </ul>
  );
}

function dueLabel(task: Task, today: string): string | null {
  if (task.dueAt) {
    const day = dueDay(task);
    return day === today
      ? `oggi alle ${formatTime(new Date(task.dueAt))}`
      : formatDateTime(task.dueAt);
  }
  return task.dueDate ? formatCalendarDate(task.dueDate) : null;
}

function TaskRow({
  task,
  onOpen,
  move,
}: {
  task: Task;
  onOpen: (uid: string) => void;
  move?: { up: boolean; down: boolean; by: (delta: 1 | -1) => void };
}) {
  const now = useNow();
  const complete = useCompleteTask();
  const done = task.completedAt !== null;
  const due = dueLabel(task, romeToday(now));
  const overdue =
    !done &&
    (task.dueAt ? Date.parse(task.dueAt) < now.getTime() : (task.dueDate ?? '9') < romeToday(now));
  const subtasksDone = task.subtasks.filter((subtask) => subtask.completedAt !== null).length;

  // mutateAsync, not mutate's callbacks: a completed to-do leaves the list (and this row
  // unmounts) before the request settles, and the toast with "Annulla" must still appear.
  const toggle = (uid: string, completed: boolean, title: string) => {
    complete.mutateAsync({ uid, completed }).then(
      () => {
        if (completed) {
          toast.success(`Completata: ${title}`, {
            action: {
              label: 'Annulla',
              onClick: () => {
                complete.mutateAsync({ uid, completed: false }).catch((error: unknown) => {
                  toast.error(errorMessage(error));
                });
              },
            },
          });
        }
      },
      (error: unknown) => toast.error(errorMessage(error)),
    );
  };

  return (
    <div className="flex items-start gap-3 p-3">
      <Checkbox
        className="mt-0.5"
        checked={done}
        onCheckedChange={(checked) => toggle(task.uid, checked === true, task.title)}
        aria-label={`Completata: ${task.title}`}
      />
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => onOpen(task.uid)}
          className={cn(
            'text-left font-medium hover:underline focus-visible:underline focus-visible:outline-none',
            done && 'text-muted-foreground line-through',
          )}
        >
          {task.title}
        </button>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {due && <span className={cn(overdue && 'font-medium text-destructive')}>{due}</span>}
          {task.priority > 0 && (
            <span className={cn('flex items-center gap-1', PRIORITY_COLORS[task.priority])}>
              <Flag className="size-3" aria-hidden />
              {TASK_PRIORITY_LABELS[task.priority]}
            </span>
          )}
          {task.project && <Badge variant="secondary">{task.project}</Badge>}
          {task.subtasks.length > 0 && (
            <span>
              {String(subtasksDone)}/{String(task.subtasks.length)} sottoattività
            </span>
          )}
        </div>
        {task.subtasks.length > 0 && !done && (
          <ul className="mt-2 space-y-1">
            {task.subtasks.map((subtask) => (
              <li key={subtask.uid} className="flex items-center gap-2">
                <Checkbox
                  checked={subtask.completedAt !== null}
                  onCheckedChange={(checked) =>
                    toggle(subtask.uid, checked === true, subtask.title)
                  }
                  aria-label={`Completata: ${subtask.title}`}
                />
                <span
                  className={cn(
                    'text-sm',
                    subtask.completedAt !== null && 'text-muted-foreground line-through',
                  )}
                >
                  {subtask.title}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {move && (move.up || move.down) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="-my-1.5 -mr-1.5 shrink-0"
              aria-label={`Azioni per ${task.title}`}
            >
              <MoreHorizontal aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onOpen(task.uid)}>
              <Pencil aria-hidden />
              Modifica
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!move.up} onSelect={() => move.by(-1)}>
              <ArrowUp aria-hidden />
              Sposta su
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!move.down} onSelect={() => move.by(1)}>
              <ArrowDown aria-hidden />
              Sposta giù
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

/** One line to jot a to-do down: title, optionally a day. */
function QuickAdd({ project }: { project: string | null }) {
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const create = useCreateTask();
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim() === '') return;
        create.mutate(
          {
            title: title.trim(),
            notes: '',
            dueDate: dueDate === '' ? null : dueDate,
            dueAt: null,
            priority: 0,
            project,
            reminders: [],
            parentUid: null,
          },
          {
            onSuccess: () => {
              setTitle('');
              setDueDate('');
            },
            onError: (error) => toast.error(errorMessage(error)),
          },
        );
      }}
    >
      <Input
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="Aggiungi un’attività e premi Invio"
        aria-label="Nuova attività"
        maxLength={300}
        className="min-w-0 flex-1 basis-60"
      />
      <Input
        type="date"
        value={dueDate}
        onChange={(event) => setDueDate(event.target.value)}
        aria-label="Scadenza (facoltativa)"
        className="w-auto"
      />
      <Button type="submit" variant="secondary" disabled={title.trim() === '' || create.isPending}>
        {create.isPending ? <QGSaving /> : <Plus aria-hidden />}
        Aggiungi
      </Button>
    </form>
  );
}
