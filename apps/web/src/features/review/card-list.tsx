import { QGCollapse, QGDeleteRow } from '@/components/qg-rows';
import { deleteWithUndo, usePendingDeletes } from '@/lib/undo';
import { cn } from '@/lib/utils';
import { MoreHorizontal, Pause, Pencil, Play, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { CARD_STATE_LABELS, clozePlainText, type Card } from '@qg/shared';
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
  const key = `card:${String(card.id)}`;
  const deleting = usePendingDeletes().has(key);
  const suspend = useSuspendCard();
  const remove = useDeleteCard();
  const preview = card.kind === 'basic' ? card.front : clozePlainText(card.front);

  const erase = () => deleteWithUndo(key, 'Scheda eliminata.', () => remove.mutateAsync(card.id));

  return (
    <QGCollapse as="li" closed={deleting}>
      <QGDeleteRow flat className="qg-row flex items-start gap-3 px-3 py-2.5" onDelete={erase}>
        <div className="min-w-0 flex-1 space-y-1">
          <button
            type="button"
            onClick={() => setEditing(true)}
            className={cn(
              'qg-row-main line-clamp-2 text-left',
              card.suspended && 'text-muted-foreground',
            )}
          >
            {preview}
          </button>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {card.kind === 'cloze' && <span>Lacuna {card.clozeOrdinal ?? 1} ·</span>}
            {card.suspended ? (
              <Badge variant="secondary">Sospesa</Badge>
            ) : (
              <span>{CARD_STATE_LABELS[card.state]}</span>
            )}
            {!card.suspended && card.state !== 'new' && (
              <span className="qg-num">· prossimo ripasso {formatDateTime(card.due)}</span>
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
            <DropdownMenuItem variant="destructive" onSelect={() => void erase()}>
              <Trash2 aria-hidden />
              Elimina
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <CardDialog entryId={card.entryId} card={card} open={editing} onOpenChange={setEditing} />
      </QGDeleteRow>
    </QGCollapse>
  );
}
