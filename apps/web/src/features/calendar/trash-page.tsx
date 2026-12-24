import { ArrowLeft, CalendarDays, ListChecks, RotateCcw, Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { QueryState } from '@/components/query-state';
import { QGHoldButton } from '@/components/qg-hold-button';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';
import { formatDateTime, formatWhen } from '@/lib/format';
import { useCalendarTrash, useEmptyCalendarTrash, useTrashAction } from './api';
import { QGEmpty, QGSaving } from '@/components/qg-motion';

/** Deleted events and to-do, kept 30 days. */
export function CalendarTrashPage() {
  const trash = useCalendarTrash();
  const action = useTrashAction();
  const empty = useEmptyCalendarTrash();
  const count = (trash.data?.events.length ?? 0) + (trash.data?.tasks.length ?? 0);

  const run = (kind: 'event' | 'task', uid: string, which: 'restore' | 'purge') =>
    action.mutate(
      { kind, uid, action: which },
      {
        onSuccess: () =>
          toast.success(which === 'restore' ? 'Ripristinato.' : 'Eliminato per sempre.'),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon" aria-label="Torna al calendario">
            <Link to="/calendario">
              <ArrowLeft aria-hidden />
            </Link>
          </Button>
          <h1 className="qg-display">Cestino del calendario</h1>
        </div>
        {count > 0 && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive">
                <Trash2 aria-hidden />
                Svuota il cestino
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Svuotare il cestino?</AlertDialogTitle>
                <AlertDialogDescription>
                  Eventi e attività nel cestino verranno eliminati per sempre.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Annulla</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() =>
                    empty.mutate(undefined, {
                      onSuccess: ({ deleted }) =>
                        toast.success(
                          deleted === 1
                            ? 'Eliminato 1 elemento.'
                            : `Eliminati ${String(deleted)} elementi.`,
                        ),
                      onError: (error) => toast.error(errorMessage(error)),
                    })
                  }
                >
                  Svuota
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </header>
      <p className="text-sm text-muted-foreground">
        Eventi e attività restano qui 30 giorni. Per eliminare subito tieni premuto il cestino
        rosso.
      </p>
      <QueryState query={trash} label="il cestino">
        {(data) =>
          count === 0 ? (
            <QGEmpty className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">
              <p>Il cestino è vuoto.</p>
            </QGEmpty>
          ) : (
            <ul className="divide-y rounded-xl border bg-card">
              {data.events.map((event) => (
                <TrashRow
                  key={event.uid}
                  icon={<CalendarDays className="size-4 text-muted-foreground" aria-hidden />}
                  title={event.title}
                  detail={`${event.rrule ? 'Serie dal ' : ''}${formatWhen(event.start, event.allDay)}`}
                  deletedAt={event.deletedAt}
                  pending={action.isPending}
                  onRestore={() => run('event', event.uid, 'restore')}
                  onPurge={() => run('event', event.uid, 'purge')}
                />
              ))}
              {data.tasks.map((task) => (
                <TrashRow
                  key={task.uid}
                  icon={<ListChecks className="size-4 text-muted-foreground" aria-hidden />}
                  title={task.title}
                  detail={
                    task.subtasks.length > 0
                      ? `Attività con ${String(task.subtasks.length)} sottoattività`
                      : 'Attività'
                  }
                  deletedAt={task.deletedAt}
                  pending={action.isPending}
                  onRestore={() => run('task', task.uid, 'restore')}
                  onPurge={() => run('task', task.uid, 'purge')}
                />
              ))}
            </ul>
          )
        }
      </QueryState>
    </div>
  );
}

function TrashRow({
  icon,
  title,
  detail,
  deletedAt,
  pending,
  onRestore,
  onPurge,
}: {
  icon: React.ReactNode;
  title: string;
  detail: string;
  deletedAt: string | null;
  pending: boolean;
  onRestore: () => void;
  onPurge: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center gap-3 p-3">
      {icon}
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{title}</p>
        <p className="qg-num text-xs text-muted-foreground">
          {detail}
          {deletedAt && ` · eliminato il ${formatDateTime(deletedAt)}`}
        </p>
      </div>
      <Button variant="outline" size="sm" disabled={pending} onClick={onRestore}>
        {pending ? <QGSaving /> : <RotateCcw aria-hidden />}
        Ripristina
      </Button>
      <QGHoldButton
        variant="ghost"
        size="sm"
        className="text-destructive hover:text-destructive"
        disabled={pending}
        onHeld={onPurge}
        aria-label={`Tieni premuto per eliminare per sempre ${title}`}
      >
        <Trash2 aria-hidden />
      </QGHoldButton>
    </li>
  );
}
