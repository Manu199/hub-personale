import { Loader2 } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import {
  HABIT_FREQUENCIES,
  HABIT_FREQUENCY_LABELS,
  HABIT_NAME_MAX,
  HABIT_TARGET_MAX,
  WEEKDAY_SHORT_LABELS,
  type Habit,
  type HabitFrequency,
} from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useCreateHabit, useUpdateHabit } from './api';

const HABIT_COLORS = [
  '#10b981',
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#f97316',
  '#eab308',
  '#ef4444',
  '#64748b',
] as const;
const ICONS = ['💧', '🏃', '📚', '🧘', '💪', '🥗', '😴', '🎸', '✍️', '🧹', '💊', '🚭'];

interface FormValues {
  name: string;
  icon: string;
  color: string;
  frequency: HabitFrequency;
  target: string;
  weekdays: number[];
}

function formFrom(habit: Habit | null): FormValues {
  return {
    name: habit?.name ?? '',
    icon: habit?.icon ?? '✅',
    color: habit?.color ?? HABIT_COLORS[0],
    frequency: habit?.frequency ?? 'daily',
    target: String(habit?.target ?? 1),
    weekdays: habit?.weekdays ?? [1, 2, 3, 4, 5, 6, 7],
  };
}

/** Creates a habit (`habit` null) or edits one. */
export function HabitDialog({
  habit,
  open,
  onOpenChange,
}: {
  habit: Habit | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open && (
          <HabitForm key={habit?.id ?? 'new'} habit={habit} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function HabitForm({ habit, onDone }: { habit: Habit | null; onDone: () => void }) {
  const id = useId();
  const [values, setValues] = useState(() => formFrom(habit));
  const create = useCreateHabit();
  const update = useUpdateHabit();
  const mutation = habit ? update : create;
  const set = (patch: Partial<FormValues>) => setValues((current) => ({ ...current, ...patch }));
  const issues = mutation.error instanceof ApiError ? mutation.error.issues : [];
  const issue = (field: string) =>
    issues.find((item) => item.path.split('.')[0] === field)?.message;

  const toggleDay = (day: number) =>
    set({
      weekdays: values.weekdays.includes(day)
        ? values.weekdays.filter((d) => d !== day)
        : [...values.weekdays, day].sort((a, b) => a - b),
    });

  const submit = (event: React.SyntheticEvent) => {
    event.preventDefault();
    const input = {
      name: values.name,
      icon: values.icon,
      color: values.color,
      frequency: values.frequency,
      target: Number(values.target),
      weekdays: values.frequency === 'weekly' ? [1, 2, 3, 4, 5, 6, 7] : values.weekdays,
    };
    const onSuccess = () => {
      toast.success(habit ? 'Abitudine aggiornata.' : 'Abitudine creata.');
      onDone();
    };
    if (habit) {
      update.mutate({ id: habit.id, input: { ...input, archived: habit.archived } }, { onSuccess });
    } else {
      create.mutate(input, { onSuccess });
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <DialogHeader>
        <DialogTitle>{habit ? 'Modifica abitudine' : 'Nuova abitudine'}</DialogTitle>
        <DialogDescription>
          Ogni giorno la segni dalla Home o da qui; la serie si allunga finché non salti.
        </DialogDescription>
      </DialogHeader>

      <Field id={`${id}-name`} label="Nome" error={issue('name')}>
        <Input
          id={`${id}-name`}
          value={values.name}
          maxLength={HABIT_NAME_MAX}
          onChange={(event) => set({ name: event.target.value })}
          placeholder="Bere 2 litri d'acqua"
          required
        />
      </Field>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Icona</legend>
        <div className="flex flex-wrap items-center gap-1.5">
          {ICONS.map((icon) => (
            <button
              key={icon}
              type="button"
              aria-label={`Icona ${icon}`}
              aria-pressed={values.icon === icon}
              onClick={() => set({ icon })}
              className={cn(
                'flex size-9 items-center justify-center rounded-md border text-lg',
                'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                values.icon === icon ? 'border-primary bg-accent' : 'hover:bg-accent',
              )}
            >
              {icon}
            </button>
          ))}
          <Input
            aria-label="Altra icona (un'emoji)"
            value={values.icon}
            maxLength={16}
            onChange={(event) => set({ icon: event.target.value })}
            className="w-16 text-center text-lg"
          />
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Colore</legend>
        <div className="flex flex-wrap gap-2">
          {HABIT_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`Colore ${color}`}
              aria-pressed={values.color === color}
              onClick={() => set({ color })}
              className={cn(
                'size-8 rounded-full ring-offset-2 ring-offset-background',
                'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                values.color === color && 'ring-2 ring-foreground',
              )}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-frequency`} label="Frequenza">
          <Select
            value={values.frequency}
            onValueChange={(value) => set({ frequency: value as HabitFrequency })}
          >
            <SelectTrigger id={`${id}-frequency`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HABIT_FREQUENCIES.map((frequency) => (
                <SelectItem key={frequency} value={frequency}>
                  {HABIT_FREQUENCY_LABELS[frequency]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field
          id={`${id}-target`}
          label={values.frequency === 'weekly' ? 'Volte a settimana' : 'Volte al giorno'}
          error={issue('target')}
        >
          <Input
            id={`${id}-target`}
            type="number"
            inputMode="numeric"
            min={1}
            max={HABIT_TARGET_MAX}
            value={values.target}
            onChange={(event) => set({ target: event.target.value })}
          />
        </Field>
      </div>

      {values.frequency === 'daily' && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Giorni</legend>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAY_SHORT_LABELS.map((label, index) => (
              <button
                key={label}
                type="button"
                aria-pressed={values.weekdays.includes(index + 1)}
                onClick={() => toggleDay(index + 1)}
                className={cn(
                  'h-9 min-w-11 rounded-md border px-2 text-sm font-medium',
                  'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                  values.weekdays.includes(index + 1)
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-accent',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {issue('weekdays') && (
            <p className="text-sm text-destructive" role="alert">
              {issue('weekdays')}
            </p>
          )}
        </fieldset>
      )}

      {issues.length === 0 && <FormError error={mutation.error} />}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Annulla
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Loader2 className="animate-spin" aria-hidden />}
          {habit ? 'Salva' : 'Crea'}
        </Button>
      </DialogFooter>
    </form>
  );
}
