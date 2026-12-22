import { EyeOff } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  CARD_BACK_MAX,
  CARD_FRONT_MAX,
  clozeOrdinals,
  type Card,
  type CardContent,
  type CardKind,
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
import { cn } from '@/lib/utils';
import { useCreateCards, useUpdateCards } from './api';
import { QGSaving } from '@/components/qg-motion';

const TEXTAREA =
  'w-full rounded-lg border border-input bg-card dark:bg-input/30 px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none';

/**
 * Creates the cards of an entry (`card` null) or edits one. A cloze text makes one card per
 * {{cN::…}}; editing it keeps the progress of the deletions that stay.
 */
export function CardDialog({
  entryId,
  card,
  open,
  onOpenChange,
}: {
  entryId: string;
  card: Card | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        {open && (
          <CardForm
            key={card?.id ?? 'new'}
            entryId={entryId}
            card={card}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CardForm({
  entryId,
  card,
  onDone,
}: {
  entryId: string;
  card: Card | null;
  onDone: () => void;
}) {
  const id = useId();
  const [kind, setKind] = useState<CardKind>(card?.kind ?? 'basic');
  const [front, setFront] = useState(card?.kind === 'basic' ? card.front : '');
  const [back, setBack] = useState(card?.kind === 'basic' ? card.back : '');
  const [text, setText] = useState(card?.kind === 'cloze' ? card.front : '');
  const [extra, setExtra] = useState(card?.kind === 'cloze' ? card.back : '');
  const clozeRef = useRef<HTMLTextAreaElement>(null);
  const create = useCreateCards();
  const update = useUpdateCards();
  const mutation = card ? update : create;
  const ordinals = clozeOrdinals(text);

  /** Wraps the selected words in the next {{cN::…}}. */
  const hideSelection = () => {
    const area = clozeRef.current;
    if (!area) return;
    const { selectionStart, selectionEnd } = area;
    const selected = text.slice(selectionStart, selectionEnd);
    if (selected.trim() === '') {
      toast.info('Seleziona prima le parole da nascondere.');
      return;
    }
    const next = (ordinals.at(-1) ?? 0) + 1;
    const wrapped = `{{c${String(next)}::${selected}}}`;
    setText(text.slice(0, selectionStart) + wrapped + text.slice(selectionEnd));
    requestAnimationFrame(() => {
      area.focus();
      area.setSelectionRange(selectionStart + wrapped.length, selectionStart + wrapped.length);
    });
  };

  const submit = (event: React.SyntheticEvent) => {
    event.preventDefault();
    const content: CardContent = kind === 'basic' ? { kind, front, back } : { kind, text, extra };
    const onSuccess = (result: { cards: Card[] }) => {
      toast.success(
        card
          ? 'Scheda aggiornata.'
          : result.cards.length === 1
            ? 'Scheda creata.'
            : `${String(result.cards.length)} schede create.`,
      );
      onDone();
    };
    if (card) update.mutate({ id: card.id, content }, { onSuccess });
    else create.mutate({ entryId, ...content }, { onSuccess });
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <DialogHeader>
        <DialogTitle>{card ? 'Modifica scheda' : 'Nuova scheda'}</DialogTitle>
        <DialogDescription>
          Domanda e risposta, oppure un testo con delle parti nascoste: ogni parte nascosta diventa
          una scheda.
        </DialogDescription>
      </DialogHeader>

      {!card && (
        <div
          className="flex w-max gap-1 rounded-lg bg-muted p-1"
          role="radiogroup"
          aria-label="Tipo di scheda"
        >
          {(
            [
              ['basic', 'Domanda e risposta'],
              ['cloze', 'Testo con lacune'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={kind === value}
              onClick={() => setKind(value)}
              className={cn(
                'qg-tap rounded-md px-3 py-1.5 text-sm font-medium',
                'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                kind === value
                  ? 'bg-card text-foreground shadow-sm dark:bg-background'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {kind === 'basic' ? (
        <>
          <Field id={`${id}-front`} label="Domanda">
            <textarea
              id={`${id}-front`}
              value={front}
              onChange={(event) => setFront(event.target.value)}
              rows={3}
              maxLength={CARD_FRONT_MAX}
              className={TEXTAREA}
            />
          </Field>
          <Field id={`${id}-back`} label="Risposta">
            <textarea
              id={`${id}-back`}
              value={back}
              onChange={(event) => setBack(event.target.value)}
              rows={4}
              maxLength={CARD_BACK_MAX}
              className={TEXTAREA}
            />
          </Field>
        </>
      ) : (
        <>
          <Field
            id={`${id}-text`}
            label="Testo"
            hint={
              ordinals.length > 0
                ? `${String(ordinals.length)} ${ordinals.length === 1 ? 'lacuna' : 'lacune'}: ${ordinals.length === 1 ? 'una scheda' : `${String(ordinals.length)} schede`}.`
                : 'Seleziona una parola e premi «Nascondi la selezione», oppure scrivi {{c1::parola}}.'
            }
          >
            <textarea
              id={`${id}-text`}
              ref={clozeRef}
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={5}
              maxLength={CARD_BACK_MAX}
              className={TEXTAREA}
            />
          </Field>
          <Button type="button" variant="outline" size="sm" onClick={hideSelection}>
            <EyeOff aria-hidden />
            Nascondi la selezione
          </Button>
          <Field id={`${id}-extra`} label="Note sotto la risposta (facoltative)">
            <textarea
              id={`${id}-extra`}
              value={extra}
              onChange={(event) => setExtra(event.target.value)}
              rows={2}
              maxLength={CARD_BACK_MAX}
              className={TEXTAREA}
            />
          </Field>
        </>
      )}

      <FormError error={mutation.error} />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Annulla
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <QGSaving />}
          {card ? 'Salva' : 'Crea'}
        </Button>
      </DialogFooter>
    </form>
  );
}
