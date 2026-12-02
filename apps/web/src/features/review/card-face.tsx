import { renderCloze, type Card } from '@qg/shared';

type CardText = Pick<Card, 'kind' | 'front' | 'back' | 'clozeOrdinal'>;

/** The question side of a card (a cloze shows its blank, with the hint if any). */
export function CardQuestion({ card }: { card: CardText }) {
  if (card.kind === 'basic') return <p className="whitespace-pre-wrap">{card.front}</p>;
  return (
    <p className="whitespace-pre-wrap">
      {renderCloze(card.front, card.clozeOrdinal ?? 1, 'question').map((segment, index) =>
        segment.kind === 'text' ? (
          <span key={index}>{segment.text}</span>
        ) : segment.kind === 'blank' ? (
          <span
            key={index}
            className="mx-0.5 rounded bg-primary/10 px-1.5 font-semibold text-primary"
          >
            [{segment.hint ?? '…'}]
          </span>
        ) : null,
      )}
    </p>
  );
}

/** The answer side: the basic answer, or the cloze text with the hidden part highlighted. */
export function CardAnswer({ card }: { card: CardText }) {
  if (card.kind === 'basic') return <p className="whitespace-pre-wrap">{card.back}</p>;
  return (
    <div className="space-y-3">
      <p className="whitespace-pre-wrap">
        {renderCloze(card.front, card.clozeOrdinal ?? 1, 'answer').map((segment, index) =>
          segment.kind === 'answer' ? (
            <mark
              key={index}
              className="mx-0.5 rounded bg-primary/15 px-1 font-semibold text-primary"
            >
              {segment.text}
            </mark>
          ) : segment.kind === 'text' ? (
            <span key={index}>{segment.text}</span>
          ) : null,
        )}
      </p>
      {card.back.trim() !== '' && (
        <p className="border-t pt-3 text-sm whitespace-pre-wrap text-muted-foreground">
          {card.back}
        </p>
      )}
    </div>
  );
}
