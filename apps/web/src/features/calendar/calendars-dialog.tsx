import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { Calendar, CalendarInput } from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { SortableList } from '@/components/sortable-list';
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
import { moved } from '@/lib/moved';
import { cn } from '@/lib/utils';
import { useCalendars, useDeleteCalendar, useReorderCalendars, useSaveCalendar } from './api';
import { QGSaving } from '@/components/qg-motion';

const PALETTE = [
  '#2563eb',
  '#0d9488',
  '#16a34a',
  '#d97706',
  '#dc2626',
  '#db2777',
  '#7c3aed',
  '#0ea5e9',
  '#64748b',
  '#a16207',
];

/** Rename, recolour, reorder, add and delete calendars. */
export function CalendarsDialog({ onClose }: { onClose: () => void }) {
  const calendars = useCalendars();
  const reorder = useReorderCalendars();
  const [editing, setEditing] = useState<Calendar | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Calendar | null>(null);
  const list = calendars.data ?? [];

  const move = (index: number, delta: number) => {
    const ids = list.map((calendar) => calendar.id);
    reorder.mutate(moved(ids, index, delta));
  };

  // One window at a time: these take the place of the list, which comes back after them.
  if (editing) {
    return (
      <CalendarEditDialog
        calendar={editing === 'new' ? undefined : editing}
        onClose={() => setEditing(null)}
      />
    );
  }
  if (deleting) {
    return (
      <DeleteCalendarDialog
        calendar={deleting}
        others={list.filter((calendar) => calendar.id !== deleting.id)}
        onClose={() => setDeleting(null)}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Calendari</DialogTitle>
          <DialogDescription>
            Tieni premuto e trascina per cambiare l&apos;ordine.
          </DialogDescription>
        </DialogHeader>
        <SortableList
          items={list}
          getId={(calendar) => calendar.id}
          onReorder={(next) => reorder.mutateAsync(next.map((calendar) => calendar.id))}
          className="divide-y rounded-lg border"
          rowClassName="flex items-center gap-2 px-3 py-2"
        >
          {(calendar, index) => (
            <>
              <span
                className="size-3 shrink-0 rounded-full"
                style={{ backgroundColor: calendar.color }}
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{calendar.name}</span>
              <span className="text-xs text-muted-foreground">
                {calendar.eventCount === 1 ? '1 evento' : `${String(calendar.eventCount)} eventi`}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={`Sposta su ${calendar.name}`}
                disabled={index === 0 || reorder.isPending}
                onClick={() => move(index, -1)}
              >
                <ArrowUp aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={`Sposta giù ${calendar.name}`}
                disabled={index === list.length - 1 || reorder.isPending}
                onClick={() => move(index, 1)}
              >
                <ArrowDown aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={`Modifica ${calendar.name}`}
                onClick={() => setEditing(calendar)}
              >
                <Pencil aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-destructive hover:text-destructive"
                aria-label={`Elimina ${calendar.name}`}
                disabled={list.length === 1}
                onClick={() => setDeleting(calendar)}
              >
                <Trash2 aria-hidden />
              </Button>
            </>
          )}
        </SortableList>
        <DialogFooter>
          <Button variant="outline" onClick={() => setEditing('new')}>
            <Plus aria-hidden />
            Nuovo calendario
          </Button>
          <Button onClick={onClose}>Fatto</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CalendarEditDialog({
  calendar,
  onClose,
}: {
  calendar?: Calendar | undefined;
  onClose: () => void;
}) {
  const save = useSaveCalendar();
  const afterSaved = useAfterSaved();
  const [form, setForm] = useState<CalendarInput>({
    name: calendar?.name ?? '',
    color: calendar?.color ?? PALETTE[0] ?? '#2563eb',
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{calendar ? 'Modifica calendario' : 'Nuovo calendario'}</DialogTitle>
          <DialogDescription className="sr-only">Nome e colore del calendario.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(
              {
                ...(calendar ? { id: calendar.id } : {}),
                input: { ...form, name: form.name.trim() },
              },
              {
                onSuccess: () => {
                  toast.success(calendar ? 'Calendario aggiornato.' : 'Calendario creato.');
                  afterSaved(onClose);
                },
              },
            );
          }}
        >
          <Field id="calendar-name" label="Nome">
            <Input
              id="calendar-name"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              maxLength={40}
              required
            />
          </Field>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Colore</legend>
            <div className="flex flex-wrap items-center gap-2">
              {PALETTE.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setForm({ ...form, color })}
                  aria-label={`Colore ${color}`}
                  aria-pressed={form.color === color}
                  className={cn(
                    'size-7 rounded-full border-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    form.color === color ? 'border-foreground' : 'border-transparent',
                  )}
                  style={{ backgroundColor: color }}
                />
              ))}
              <Label className="flex items-center gap-1 text-xs text-muted-foreground">
                altro
                <input
                  type="color"
                  value={form.color}
                  onChange={(event) => setForm({ ...form, color: event.target.value })}
                  className="size-7 cursor-pointer rounded border bg-transparent"
                />
              </Label>
            </div>
          </fieldset>
          <FormError error={save.error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Annulla
            </Button>
            <QGSaveButton type="submit" mutation={save} disabled={form.name.trim() === ''}>
              Salva
            </QGSaveButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteCalendarDialog({
  calendar,
  others,
  onClose,
}: {
  calendar: Calendar;
  others: Calendar[];
  onClose: () => void;
}) {
  const remove = useDeleteCalendar();
  const [moveTo, setMoveTo] = useState(String(others[0]?.id ?? ''));
  const hasEvents = calendar.eventCount > 0;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Eliminare «{calendar.name}»?</DialogTitle>
          <DialogDescription>
            {hasEvents
              ? 'Gli eventi del calendario (anche quelli nel cestino) non vengono eliminati: scegli dove spostarli.'
              : 'Il calendario è vuoto.'}
          </DialogDescription>
        </DialogHeader>
        {hasEvents && (
          <Field id="calendar-move-to" label="Sposta gli eventi in">
            <Select value={moveTo} onValueChange={setMoveTo}>
              <SelectTrigger id="calendar-move-to" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {others.map((other) => (
                  <SelectItem key={other.id} value={String(other.id)}>
                    {other.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        <FormError error={remove.error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annulla
          </Button>
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={() =>
              remove.mutate(
                { id: calendar.id, ...(hasEvents ? { moveTo: Number(moveTo) } : {}) },
                {
                  onSuccess: () => {
                    toast.success('Calendario eliminato.');
                    onClose();
                  },
                },
              )
            }
          >
            {remove.isPending && <QGSaving />}
            Elimina
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
