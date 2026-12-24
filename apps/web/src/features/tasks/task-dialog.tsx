import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2, X } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { TASK_PRIORITY_LABELS, taskSchema, type Subtask, type Task } from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { SortableList } from '@/components/sortable-list';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { RemindersEditor } from '@/features/calendar/reminders-editor';
import { QGSaveButton } from '@/components/qg-save-button';
import { useAfterSaved } from '@/lib/use-after-saved';
import { apiRequest, errorMessage } from '@/lib/api';
import { fromRomeInputValue, romeToday, toRomeInputValue } from '@/lib/rome-time';
import { offerUndo } from '@/lib/undo';
import { cn } from '@/lib/utils';
import {
  taskKeys,
  useCompleteTask,
  useCreateTask,
  useDeleteTask,
  useReorderTasks,
  useRestoreTask,
  useTaskProjects,
  useUpdateTask,
} from './api';
import { QGSaving } from '@/components/qg-motion';

type DueMode = 'none' | 'date' | 'datetime';

interface TaskFormValues {
  title: string;
  notes: string;
  dueMode: DueMode;
  dueDate: string;
  dueTime: string;
  priority: 0 | 1 | 2 | 3;
  project: string;
  reminders: number[];
  completed: boolean;
}

function formFromTask(task: Subtask | null, defaults: { dueDate?: string } = {}): TaskFormValues {
  const dueAt = task?.dueAt ? toRomeInputValue(task.dueAt) : null;
  return {
    title: task?.title ?? '',
    notes: task?.notes ?? '',
    dueMode: dueAt ? 'datetime' : task?.dueDate || defaults.dueDate ? 'date' : 'none',
    dueDate: dueAt?.slice(0, 10) ?? task?.dueDate ?? defaults.dueDate ?? romeToday(),
    dueTime: dueAt?.slice(11) ?? '18:00',
    priority: (task?.priority ?? 0) as 0 | 1 | 2 | 3,
    project: task?.project ?? '',
    reminders: task?.reminders ?? [],
    completed: (task?.completedAt ?? null) !== null,
  };
}

function formToApi(values: TaskFormValues) {
  const dueAt =
    values.dueMode === 'datetime'
      ? fromRomeInputValue(`${values.dueDate}T${values.dueTime}`)
      : null;
  return {
    title: values.title.trim(),
    notes: values.notes,
    dueDate: values.dueMode === 'date' ? values.dueDate : null,
    dueAt,
    priority: values.priority,
    project: values.project.trim() === '' ? null : values.project.trim(),
    reminders: values.dueMode === 'none' ? [] : values.reminders,
  };
}

/** Create a to-do (or a subtask of `parentUid`), or edit one by uid. */
export function TaskDialog({
  uid,
  parentUid,
  defaultDueDate,
  onClose,
}: {
  uid?: string;
  parentUid?: string;
  defaultDueDate?: string;
  onClose: () => void;
}) {
  const task = useQuery({
    queryKey: [...taskKeys.all, 'detail', uid ?? ''],
    queryFn: ({ signal }) =>
      apiRequest(`/api/tasks/${encodeURIComponent(uid ?? '')}`, taskSchema, { signal }),
    enabled: uid !== undefined,
  });

  let body: React.ReactNode;
  if (uid !== undefined && task.isError) {
    body = (
      <p className="text-sm text-destructive" role="alert">
        {errorMessage(task.error)}
      </p>
    );
  } else if (uid !== undefined && !task.data) {
    body = (
      <div role="status" aria-label="Caricamento in corso" className="space-y-3">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  } else {
    body = (
      <TaskForm
        task={task.data ?? null}
        parentUid={parentUid ?? null}
        initial={formFromTask(task.data ?? null, defaultDueDate ? { dueDate: defaultDueDate } : {})}
        onClose={onClose}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {uid ? 'Modifica attività' : parentUid ? 'Nuova sottoattività' : 'Nuova attività'}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Titolo, scadenza, priorità, progetto e promemoria dell’attività.
          </DialogDescription>
        </DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  );
}

function TaskForm({
  task,
  parentUid,
  initial,
  onClose,
}: {
  task: Task | null;
  parentUid: string | null;
  initial: TaskFormValues;
  onClose: () => void;
}) {
  const id = useId();
  const [values, setValues] = useState(initial);
  const projects = useTaskProjects();
  const create = useCreateTask();
  const update = useUpdateTask();
  const remove = useDeleteTask();
  const restore = useRestoreTask();
  const set = (patch: Partial<TaskFormValues>) => {
    setValues((current) => ({ ...current, ...patch }));
  };
  const pending = create.isPending || update.isPending || remove.isPending;
  const afterSaved = useAfterSaved({ always: true });

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const input = formToApi(values);
        if (task) {
          update.mutate(
            { uid: task.uid, input: { ...input, completed: values.completed } },
            {
              onSuccess: () => {
                toast.success('Attività aggiornata.');
                afterSaved(onClose);
              },
            },
          );
        } else {
          create.mutate(
            { ...input, parentUid },
            {
              onSuccess: () => {
                toast.success(parentUid ? 'Sottoattività aggiunta.' : 'Attività creata.');
                afterSaved(onClose);
              },
            },
          );
        }
      }}
    >
      <Field id={`${id}-title`} label="Cosa c’è da fare">
        <Input
          id={`${id}-title`}
          value={values.title}
          onChange={(event) => set({ title: event.target.value })}
          maxLength={300}
          required
          autoFocus={task === null}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-due`} label="Scadenza">
          <Select
            value={values.dueMode}
            onValueChange={(dueMode) => set({ dueMode: dueMode as DueMode })}
          >
            <SelectTrigger id={`${id}-due`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Nessuna</SelectItem>
              <SelectItem value="date">Un giorno</SelectItem>
              <SelectItem value="datetime">Giorno e ora</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field id={`${id}-priority`} label="Priorità">
          <Select
            value={String(values.priority)}
            onValueChange={(priority) => set({ priority: Number(priority) as 0 | 1 | 2 | 3 })}
          >
            <SelectTrigger id={`${id}-priority`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TASK_PRIORITY_LABELS.map((label, value) => (
                <SelectItem key={label} value={String(value)}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      {values.dueMode !== 'none' && (
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <Input
            type="date"
            aria-label="Giorno di scadenza"
            value={values.dueDate}
            onChange={(event) => {
              if (event.target.value) set({ dueDate: event.target.value });
            }}
            required
          />
          {values.dueMode === 'datetime' && (
            <Input
              type="time"
              className="min-w-28"
              aria-label="Ora di scadenza"
              value={values.dueTime}
              onChange={(event) => {
                if (event.target.value) set({ dueTime: event.target.value });
              }}
              required
            />
          )}
        </div>
      )}

      {parentUid === null && (task?.parentUid ?? null) === null && (
        <Field id={`${id}-project`} label="Progetto o etichetta (facoltativo)">
          <Input
            id={`${id}-project`}
            value={values.project}
            onChange={(event) => set({ project: event.target.value })}
            maxLength={60}
            list={`${id}-projects`}
            autoComplete="off"
          />
          <datalist id={`${id}-projects`}>
            {(projects.data ?? []).map((project) => (
              <option key={project.name} value={project.name} />
            ))}
          </datalist>
        </Field>
      )}

      <Field id={`${id}-notes`} label="Note (facoltative)">
        <textarea
          id={`${id}-notes`}
          value={values.notes}
          onChange={(event) => set({ notes: event.target.value })}
          rows={3}
          maxLength={10_000}
          className="w-full rounded-lg border border-input bg-card dark:bg-input/30 px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        />
      </Field>

      {values.dueMode !== 'none' && (
        <RemindersEditor
          value={values.reminders}
          allDay={values.dueMode === 'date'}
          onChange={(reminders) => set({ reminders })}
        />
      )}

      {task && (
        <div className="flex items-center gap-2">
          <Checkbox
            id={`${id}-completed`}
            checked={values.completed}
            onCheckedChange={(checked) => set({ completed: checked === true })}
          />
          <Label htmlFor={`${id}-completed`} className="font-normal">
            Completata
          </Label>
        </div>
      )}

      {task?.parentUid === null && <Subtasks task={task} />}

      <FormError error={create.error ?? update.error ?? remove.error} />
      <DialogFooter className="gap-2 sm:justify-between">
        {task ? (
          <Button
            type="button"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            disabled={pending}
            onClick={() => {
              // mutateAsync: the refetched task is gone (404) and unmounts this form before
              // mutate's own callbacks would run.
              void remove.mutateAsync(task.uid).then(
                () => {
                  void offerUndo('Attività spostata nel cestino.', () =>
                    restore.mutateAsync(task.uid),
                  );
                  onClose();
                },
                (error: unknown) => toast.error(errorMessage(error)),
              );
            }}
          >
            <Trash2 aria-hidden />
            Elimina
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Annulla
          </Button>
          <QGSaveButton
            type="submit"
            mutation={task ? update : create}
            disabled={values.title.trim() === '' || pending}
          >
            Salva
          </QGSaveButton>
        </div>
      </DialogFooter>
    </form>
  );
}

/** Inline list of subtasks: tick, remove, add. Changes are saved immediately. */
function Subtasks({ task }: { task: Task }) {
  const id = useId();
  const [title, setTitle] = useState('');
  const create = useCreateTask();
  const complete = useCompleteTask();
  const remove = useDeleteTask();
  const reorder = useReorderTasks();
  const done = task.subtasks.filter((subtask) => subtask.completedAt !== null).length;

  const add = () => {
    if (title.trim() === '') return;
    create.mutate(
      {
        title: title.trim(),
        notes: '',
        dueDate: null,
        dueAt: null,
        priority: 0,
        project: null,
        reminders: [],
        parentUid: task.uid,
      },
      { onSuccess: () => setTitle(''), onError: (error) => toast.error(errorMessage(error)) },
    );
  };

  return (
    <section aria-labelledby={`${id}-heading`} className="space-y-2">
      <h3 id={`${id}-heading`} className="text-sm font-medium">
        Sottoattività{' '}
        {task.subtasks.length > 0 && (
          <span className="font-normal text-muted-foreground">
            ({String(done)}/{String(task.subtasks.length)})
          </span>
        )}
      </h3>
      {task.subtasks.length > 0 && (
        <SortableList
          items={task.subtasks}
          getId={(subtask) => subtask.uid}
          onReorder={(next) => reorder.mutateAsync(next.map((subtask) => subtask.uid))}
          className="space-y-1"
          rowClassName="flex items-center gap-2 rounded-md px-1 py-0.5 hover:bg-muted/50"
        >
          {(subtask) => (
            <>
              <Checkbox
                checked={subtask.completedAt !== null}
                onCheckedChange={(checked) =>
                  complete.mutate({ uid: subtask.uid, completed: checked === true })
                }
                aria-label={`Completata: ${subtask.title}`}
              />
              <span
                className={cn(
                  'min-w-0 flex-1 truncate text-sm',
                  subtask.completedAt !== null && 'text-muted-foreground line-through',
                )}
              >
                {subtask.title}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label={`Elimina la sottoattività ${subtask.title}`}
                onClick={() => remove.mutate(subtask.uid)}
              >
                <X aria-hidden />
              </Button>
            </>
          )}
        </SortableList>
      )}
      <div className="flex gap-2">
        <Input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              add();
            }
          }}
          placeholder="Aggiungi una sottoattività"
          aria-label="Nuova sottoattività"
          maxLength={300}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Aggiungi la sottoattività"
          disabled={title.trim() === '' || create.isPending}
          onClick={add}
        >
          {create.isPending ? <QGSaving /> : <Plus aria-hidden />}
        </Button>
      </div>
    </section>
  );
}
