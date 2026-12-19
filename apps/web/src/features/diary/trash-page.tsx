import { ArrowLeft, RotateCcw, Trash2 } from 'lucide-react';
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
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useEmptyTrash, useEntries, useEntryAction } from './api';
import { QGAnimatedMark, QGSaving } from '@/components/qg-motion';

export function TrashPage() {
  const trash = useEntries({}, true);
  const action = useEntryAction();
  const empty = useEmptyTrash();
  const entries = trash.data?.pages.flatMap((page) => page.entries) ?? [];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon" aria-label="Torna al diario">
            <Link to="/diario">
              <ArrowLeft aria-hidden />
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight">Cestino</h1>
        </div>
        {entries.length > 0 && (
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
                  Tutte le voci nel cestino verranno eliminate per sempre.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Annulla</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() =>
                    empty.mutate(undefined, {
                      onSuccess: ({ deleted }) =>
                        toast.success(`Eliminate ${String(deleted)} voci.`),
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
        Le voci restano qui 30 giorni, poi vengono eliminate in automatico.
      </p>
      {trash.isPending ? (
        <Skeleton className="h-32 w-full" />
      ) : entries.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">
          <QGAnimatedMark variant="idle" size={36} />
          <p>Il cestino è vuoto.</p>
        </div>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {entries.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <Link to={`/diario/${entry.id}`} className="font-medium hover:underline">
                  {entry.locked ? 'Voce privata' : (entry.title ?? 'Senza titolo')}
                </Link>
                <p className="text-xs text-muted-foreground">
                  Cestinata il {formatDateTime(entry.deletedAt ?? '')}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={action.isPending}
                onClick={() =>
                  action.mutate(
                    { id: entry.id, action: 'restore' },
                    {
                      onSuccess: () => toast.success('Voce ripristinata.'),
                      onError: (error) => toast.error(errorMessage(error)),
                    },
                  )
                }
              >
                {action.isPending ? <QGSaving /> : <RotateCcw aria-hidden />}
                Ripristina
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
