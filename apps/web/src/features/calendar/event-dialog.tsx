import { FormSkeleton } from '@/components/skeletons';
import { offerUndo } from '@/lib/undo';
import { MapPin, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { addDays, type Calendar, type EditScope, type EventDetail } from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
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
import { QGSaveButton } from '@/components/qg-save-button';
import { useAfterSaved } from '@/lib/use-after-saved';
import { errorMessage } from '@/lib/api';
import { fromRomeInputValue, toRomeInputValue } from '@/lib/rome-time';
import {
  useCalendars,
  useCreateEvent,
  useDeleteEvent,
  useEventDetail,
  useTrashAction,
  useUpdateEvent,
} from './api';
import {
  FormProblem,
  formFromEvent,
  formToApi,
  newEventForm,
  type EventFormValues,
} from './event-form';
import { RecurrenceEditor } from './recurrence-editor';
import { RemindersEditor } from './reminders-editor';
import { ScopeChoice } from './scope-dialog';

export type EventDialogTarget =
  | { kind: 'new'; slot: { allDay: boolean; start: string; end: string } }
  | { kind: 'edit'; uid: string; recurrenceId: string | null };

/** Create or edit an event. Editing loads the series and the clicked occurrence first. */
export function EventDialog({
  target,
  onClose,
}: {
  target: EventDialogTarget;
  onClose: () => void;
}) {
  const calendars = useCalendars();
  const detail = useEventDetail(
    target.kind === 'edit' ? target.uid : null,
    target.kind === 'edit' ? target.recurrenceId : null,
  );

  let body: React.ReactNode;
  if (calendars.isError || detail.isError) {
    body = (
      <p className="text-sm text-destructive" role="alert">
        {errorMessage(calendars.error ?? detail.error)}
      </p>
    );
  } else if (!calendars.data || (target.kind === 'edit' && detail.data === undefined)) {
    body = <FormSkeleton fields={4} />;
  } else {
    const calendarList = calendars.data;
    const initial =
      target.kind === 'new'
        ? newEventForm(calendarList[0]?.id ?? 0, target.slot)
        : detail.data
          ? formFromEvent(detail.data.event, detail.data.occurrence)
          : newEventForm(calendarList[0]?.id ?? 0, { allDay: true, start: '', end: '' });
    body = (
      <EventForm
        key={target.kind === 'edit' ? `${target.uid}|${target.recurrenceId ?? ''}` : 'new'}
        calendars={calendarList}
        initial={initial}
        detail={target.kind === 'edit' ? (detail.data ?? null) : null}
        onClose={onClose}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{target.kind === 'new' ? 'Nuovo evento' : 'Modifica evento'}</DialogTitle>
          <DialogDescription className="sr-only">
            Titolo, orari, ripetizione e promemoria dell’evento.
          </DialogDescription>
        </DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  );
}

/** Keeps the duration when the start moves, like every calendar app does. */
function moveStart(
  values: EventFormValues,
  patch: { startDate?: string; startTime?: string },
): EventFormValues {
  const next = { ...values, ...patch };
  if (values.allDay) {
    const days = Math.max(
      0,
      (Date.parse(values.endDate) - Date.parse(values.startDate)) / 86_400_000,
    );
    return { ...next, endDate: addDays(next.startDate, days) };
  }
  const oldStart = fromRomeInputValue(`${values.startDate}T${values.startTime}`);
  const oldEnd = fromRomeInputValue(`${values.endDate}T${values.endTime}`);
  const newStart = fromRomeInputValue(`${next.startDate}T${next.startTime}`);
  if (oldStart === null || oldEnd === null || newStart === null) return next;
  const duration = Math.max(0, Date.parse(oldEnd) - Date.parse(oldStart));
  const end = toRomeInputValue(new Date(Date.parse(newStart) + duration));
  return { ...next, endDate: end.slice(0, 10), endTime: end.slice(11) };
}

function EventForm({
  calendars,
  initial,
  detail,
  onClose,
}: {
  calendars: Calendar[];
  initial: EventFormValues;
  detail: EventDetail | null;
  onClose: () => void;
}) {
  const [values, setValues] = useState(initial);
  const [problem, setProblem] = useState<{
    message: string;
    field: FormProblem['field'];
    attempt: number;
  } | null>(null);
  // A series that was split refetches and unmounts this form: the dialog closes anyway.
  const afterSaved = useAfterSaved({ always: true });
  const [asking, setAsking] = useState<'edit' | 'delete' | null>(null);
  const create = useCreateEvent();
  const update = useUpdateEvent();
  const remove = useDeleteEvent();
  const trashAction = useTrashAction();
  const set = (patch: Partial<EventFormValues>) => {
    setValues((current) => ({ ...current, ...patch }));
  };

  const recurring = detail !== null && detail.event.rrule !== null;
  const recurrenceId = detail?.occurrence?.recurrenceId ?? null;
  const ruleChanged = JSON.stringify(values.recurrence) !== JSON.stringify(initial.recurrence);
  const pending = create.isPending || update.isPending || remove.isPending;

  const save = (scope: EditScope) => {
    setAsking(null);
    let api: ReturnType<typeof formToApi>;
    try {
      api = formToApi(values);
    } catch (error) {
      if (error instanceof FormProblem) {
        const { message, field } = error;
        setProblem((last) => ({ message, field, attempt: (last?.attempt ?? 0) + 1 }));
        return;
      }
      throw error;
    }
    setProblem(null);
    const fields = {
      calendarId: values.calendarId,
      title: values.title.trim(),
      description: values.description,
      location: values.location.trim(),
      reminders: values.reminders,
      ...api,
    };
    if (detail === null) {
      create.mutate(fields, {
        onSuccess: () => {
          toast.success('Evento creato.');
          afterSaved(onClose);
        },
      });
      return;
    }
    // mutateAsync: after "this and the following" the edited occurrence leaves the old series,
    // its detail refetches as 404 and unmounts this form before mutate's callbacks would run.
    // Errors stay visible through update.error below.
    update
      .mutateAsync({
        uid: detail.event.uid,
        input: {
          ...fields,
          scope,
          recurrenceId: scope === 'all' && !recurring ? null : recurrenceId,
          expectedSequence: detail.event.sequence,
        },
      })
      .then(
        () => {
          toast.success('Evento aggiornato.');
          afterSaved(onClose);
        },
        () => undefined,
      );
  };

  const destroy = (scope: EditScope) => {
    setAsking(null);
    if (!detail) return;
    const uid = detail.event.uid;
    // mutateAsync: the refetched event or occurrence is gone (404) and unmounts this form
    // before mutate's own callbacks would run. Errors show through remove.error.
    remove.mutateAsync({ uid, scope, recurrenceId }).then(
      () => {
        if (scope === 'all') {
          void offerUndo('Evento spostato nel cestino.', () =>
            trashAction.mutateAsync({ kind: 'event', uid, action: 'restore' }),
          );
        } else {
          toast.success(scope === 'this' ? 'Occorrenza eliminata.' : 'Occorrenze eliminate.');
        }
        onClose();
      },
      () => undefined,
    );
  };

  // In this same window, keeping what was typed.
  if (asking) {
    return (
      <ScopeChoice
        action={asking}
        allowThis={asking === 'delete' || !ruleChanged}
        onCancel={() => setAsking(null)}
        onChoose={(scope) => {
          if (asking === 'edit') save(scope);
          else destroy(scope);
        }}
      />
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (recurring) setAsking('edit');
        else save('all');
      }}
    >
      <Field id="event-title" label="Titolo">
        <Input
          id="event-title"
          value={values.title}
          onChange={(event) => set({ title: event.target.value })}
          maxLength={200}
          required
          autoFocus={detail === null}
        />
      </Field>

      <Field id="event-calendar" label="Calendario">
        <Select
          value={String(values.calendarId)}
          onValueChange={(id) => set({ calendarId: Number(id) })}
        >
          <SelectTrigger id="event-calendar" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {calendars.map((calendar) => (
              <SelectItem key={calendar.id} value={String(calendar.id)}>
                <span
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: calendar.color }}
                  aria-hidden
                />
                {calendar.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <div className="flex items-center gap-2">
        <Checkbox
          id="event-all-day"
          checked={values.allDay}
          onCheckedChange={(checked) => {
            const allDay = checked === true;
            set(
              allDay
                ? {
                    allDay,
                    endDate: values.endDate < values.startDate ? values.startDate : values.endDate,
                    reminders: [],
                  }
                : { allDay, reminders: [10] },
            );
          }}
        />
        <Label htmlFor="event-all-day" className="font-normal">
          Tutto il giorno
        </Label>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <Field
          id="event-start-date"
          label="Inizio"
          refused={problem?.field === 'start'}
          attempt={problem?.attempt ?? 0}
        >
          <Input
            id="event-start-date"
            type="date"
            value={values.startDate}
            onChange={(event) => {
              if (event.target.value)
                setValues((current) => moveStart(current, { startDate: event.target.value }));
            }}
            required
          />
        </Field>
        {!values.allDay && (
          <Field id="event-start-time" label="Ora di inizio">
            <Input
              id="event-start-time"
              type="time"
              className="min-w-28"
              value={values.startTime}
              onChange={(event) => {
                if (event.target.value)
                  setValues((current) => moveStart(current, { startTime: event.target.value }));
              }}
              required
            />
          </Field>
        )}
        <Field
          id="event-end-date"
          label="Fine"
          refused={problem?.field === 'end'}
          attempt={problem?.attempt ?? 0}
        >
          <Input
            id="event-end-date"
            type="date"
            value={values.endDate}
            min={values.startDate}
            onChange={(event) => {
              if (event.target.value) set({ endDate: event.target.value });
            }}
            required
          />
        </Field>
        {!values.allDay && (
          <Field id="event-end-time" label="Ora di fine">
            <Input
              id="event-end-time"
              type="time"
              className="min-w-28"
              value={values.endTime}
              onChange={(event) => {
                if (event.target.value) set({ endTime: event.target.value });
              }}
              required
            />
          </Field>
        )}
      </div>

      <RecurrenceEditor
        value={values.recurrence}
        startDate={values.startDate}
        onChange={(recurrence) => set({ recurrence })}
      />

      <Field id="event-location" label="Luogo (facoltativo)">
        <div className="relative">
          <MapPin
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            id="event-location"
            value={values.location}
            onChange={(event) => set({ location: event.target.value })}
            maxLength={300}
            className="pl-9"
          />
        </div>
      </Field>

      <Field id="event-description" label="Descrizione (facoltativa)">
        <textarea
          id="event-description"
          value={values.description}
          onChange={(event) => set({ description: event.target.value })}
          rows={3}
          maxLength={10_000}
          className="w-full rounded-lg border border-input bg-card dark:bg-input/30 px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        />
      </Field>

      <RemindersEditor
        value={values.reminders}
        allDay={values.allDay}
        onChange={(reminders) => set({ reminders })}
      />

      {problem && (
        <p className="text-sm text-destructive" role="alert">
          {problem.message}
        </p>
      )}
      <FormError error={create.error ?? update.error ?? remove.error} />

      <DialogFooter className="gap-2 sm:justify-between">
        {detail ? (
          <Button
            type="button"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            onClick={() => {
              if (recurring) setAsking('delete');
              else destroy('all');
            }}
            disabled={pending}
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
            mutation={detail ? update : create}
            disabled={values.title.trim() === '' || pending}
          >
            Salva
          </QGSaveButton>
        </div>
      </DialogFooter>
    </form>
  );
}
