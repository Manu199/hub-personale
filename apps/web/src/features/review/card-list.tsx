import { MoreHorizontal, Pause, Pencil, Play, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { CARD_STATE_LABELS, clozePlainText, type Card } from '@qg/shared';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useDeleteCard, useSuspendCard } from './api';
import { CardDialog } from './card-dialog';
import { IconSwap } from '@/lib/motion';

/** Cards with their state and next review; edit, suspend and delete from the menu. */
export function CardList({ cards, showEntry }: { cards: Card[]; showEntry: boolean }) {
  return (
    <ul className="divide-y rounded-xl border" aria-label="Schede">
      {cards.map((card) => (
        <CardRow key={card.id} card={card} showEntry={showEntry} />
      ))}
    </ul>
  );
}

function CardRow({ card, showEntry }: { card: Card; showEntry: boolean }) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const suspend = useSuspendCard();
  const remove = useDeleteCard();
  const preview = card.kind === 'basic' ? card.front : clozePlainText(card.front);

  return (
    <li className="flex items-start gap-3 px-3 py-2.5">
      <div className="min-w-0 flex-1 space-y-1">
        <p className={card.suspended ? 'line-clamp-2 text-muted-foreground' : 'line-clamp-2'}>
          {preview}
        </p>
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {card.kind === 'cloze' && (
            <Badge variant="outline">Lacuna {card.clozeOrdinal ?? 1}</Badge>
          )}
          {card.suspended ? (
            <Badge variant="secondary">Sospesa</Badge>
          ) : (
            <Badge variant="secondary">{CARD_STATE_LABELS[card.state]}</Badge>
          )}
          {!card.suspended && card.state !== 'new' && (
            <span className="qg-num">prossimo ripasso {formatDateTime(card.due)}</span>
          )}
          {showEntry && (
            <Link to={`/diario/${card.entryId}`} className="underline underline-offset-2">
              {card.entryTitle ?? 'Voce senza titolo'}
            </Link>
          )}
        </div>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Azioni per la scheda">
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setEditing(true)}>
            <Pencil aria-hidden />
            Modifica
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() =>
              suspend.mutate(
                { id: card.id, suspended: !card.suspended },
                {
                  onSuccess: () =>
                    toast.success(card.suspended ? 'Scheda riattivata.' : 'Scheda sospesa.'),
                  onError: (error) => toast.error(errorMessage(error)),
                },
              )
            }
          >
            <IconSwap swapKey={card.suspended ? 'play' : 'pause'}>
              {card.suspended ? <Play aria-hidden /> : <Pause aria-hidden />}
            </IconSwap>
            {card.suspended ? 'Riattiva' : 'Sospendi'}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}>
            <Trash2 aria-hidden />
            Elimina
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <CardDialog entryId={card.entryId} card={card} open={editing} onOpenChange={setEditing} />

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminare la scheda?</AlertDialogTitle>
            <AlertDialogDescription>
              {card.kind === 'cloze'
                ? 'Si eliminano tutte le schede di questo testo, con i loro ripassi.'
                : 'Si perdono anche i suoi ripassi.'}{' '}
              Non si può annullare.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-status-foreground hover:bg-destructive/90"
              onClick={() => {
                remove
                  .mutateAsync(card.id)
                  .then(() => toast.success('Scheda eliminata.'))
                  .catch((error: unknown) => toast.error(errorMessage(error)));
              }}
            >
              Elimina
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}
