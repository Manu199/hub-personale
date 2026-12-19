import { GraduationCap } from 'lucide-react';
import { addDays } from '@qg/shared';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { formatCalendarDate, formatDateTime, formatTime, formatWhen } from '@/lib/format';
import { romeToday } from '@/lib/rome-time';
import { useSchoolEvent } from './api';
import { SCHOOL_KINDS } from './kinds';

/** "ven 11 dic 2026, 21:00–22:00", or the days of an all-day event (end shown inclusive). */
function describeWhen(start: string, end: string, allDay: boolean): string {
  if (allDay) {
    const last = addDays(end, -1);
    return last === start
      ? formatCalendarDate(start)
      : `dal ${formatCalendarDate(start)} al ${formatCalendarDate(last)}`;
  }
  const sameDay = romeToday(new Date(start)) === romeToday(new Date(end));
  return sameDay
    ? `${formatWhen(start, false)}–${formatTime(new Date(end))}`
    : `${formatWhen(start, false)} – ${formatWhen(end, false)}`;
}

/** Details of a register event: read-only, it changes only in the register. */
export function SchoolEventDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const query = useSchoolEvent(id);
  const event = query.data;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GraduationCap className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            {event ? event.title : 'Evento del registro'}
          </DialogTitle>
          <DialogDescription>Importato dal registro scolastico: si modifica lì.</DialogDescription>
        </DialogHeader>
        {query.isPending && (
          <div className="space-y-2" aria-label="Caricamento">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-16 w-full" />
          </div>
        )}
        {query.isError && (
          <p className="text-sm text-destructive" role="alert">
            {errorMessage(query.error)}
          </p>
        )}
        {event && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                style={{ borderColor: SCHOOL_KINDS[event.kind].color }}
                className="gap-1.5"
              >
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: SCHOOL_KINDS[event.kind].color }}
                  aria-hidden
                />
                {SCHOOL_KINDS[event.kind].label}
              </Badge>
              {event.removedAt && (
                <Badge variant="destructive">Non più presente nel registro</Badge>
              )}
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
              <dt className="text-muted-foreground">Materia</dt>
              <dd>{event.subject ?? 'Non indicata'}</dd>
              <dt className="text-muted-foreground">Quando</dt>
              <dd className="first-letter:uppercase">
                {describeWhen(event.start, event.end, event.allDay)}
              </dd>
            </dl>
            {event.description !== '' && (
              <p className="whitespace-pre-line rounded-md bg-muted/60 px-3 py-2">
                {event.description}
              </p>
            )}
            <p className="qg-num text-xs text-muted-foreground">
              Visto la prima volta il {formatDateTime(event.firstSeenAt)}
              {event.updatedAt !== event.firstSeenAt &&
                `, aggiornato il ${formatDateTime(event.updatedAt)}`}
              .
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
