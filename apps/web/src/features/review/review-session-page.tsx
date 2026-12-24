import { CardsSkeleton } from '@/components/skeletons';
import { CheckCircle2, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import {
  REVIEW_RATINGS,
  REVIEW_RATING_LABELS,
  type ReviewQueue,
  type ReviewRating,
} from '@qg/shared';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useTags } from '@/features/diary/api';
import { errorMessage } from '@/lib/api';
import { formatTime } from '@/lib/format';
import { isTyping } from '@/lib/is-typing';
import { cn } from '@/lib/utils';
import { useAnswerCard, useReviewQueue, useUndoReview } from './api';
import { CardAnswer, CardQuestion } from './card-face';
import { formatInterval } from './format-interval';
import { QGSaving } from '@/components/qg-motion';

const ALL_TAGS = '__all';
/** Longer than this on one card means the phone was put down: it is not counted. */
const MAX_DURATION_MS = 10 * 60_000;

const RATING_STYLES: Record<ReviewRating, string> = {
  1: 'border-destructive/50 hover:bg-destructive/10',
  2: 'border-warning/50 hover:bg-warning/10',
  3: 'border-success/50 hover:bg-success/10',
  4: 'border-primary/50 hover:bg-primary/10',
};

export function ReviewSessionPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tag = searchParams.get('tag');
  const queue = useReviewQueue(tag);
  const tags = useTags();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Select
          value={tag ?? ALL_TAGS}
          onValueChange={(value) =>
            setSearchParams(value === ALL_TAGS ? {} : { tag: value }, { replace: true })
          }
        >
          <SelectTrigger className="w-56" aria-label="Ripassa solo un tag">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_TAGS}>Tutte le schede</SelectItem>
            {tags.data?.map((item) => (
              <SelectItem key={item.path} value={item.path}>
                #{item.path}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {queue.data && <Counts counts={queue.data.counts} />}
      </div>
      <QueryState
        query={queue}
        label="le schede da ripassare"
        skeleton={<CardsSkeleton cards={1} lines={4} />}
      >
        {(data) => <Session queue={data} onRefresh={() => void queue.refetch()} />}
      </QueryState>
    </div>
  );
}

function Counts({ counts }: { counts: ReviewQueue['counts'] }) {
  return (
    <dl className="flex gap-3 text-sm" aria-label="Schede di oggi">
      <div className="flex gap-1">
        <dt className="text-muted-foreground">Nuove</dt>
        <dd className="font-semibold text-primary qg-num">{counts.new}</dd>
      </div>
      <div className="flex gap-1">
        <dt className="text-muted-foreground">In apprendimento</dt>
        <dd className="font-semibold text-destructive qg-num">{counts.learning}</dd>
      </div>
      <div className="flex gap-1">
        <dt className="text-muted-foreground">Da ripassare</dt>
        <dd className="font-semibold text-success qg-num">{counts.review}</dd>
      </div>
    </dl>
  );
}

function Session({ queue, onRefresh }: { queue: ReviewQueue; onRefresh: () => void }) {
  const card = queue.cards[0];
  const [done, setDone] = useState(0);
  const answer = useAnswerCard();
  const undo = useUndoReview();
  const busy = answer.isPending || undo.isPending;

  // Learning cards come back later today: reload when the first one is due.
  const nextAt = queue.nextLearningAt;
  useEffect(() => {
    if (card || !nextAt) return;
    const wait = Date.parse(nextAt) - Date.now();
    const timer = setTimeout(onRefresh, Math.max(wait, 0) + 1000);
    return () => clearTimeout(timer);
  }, [card, nextAt, onRefresh]);

  const rate = (id: number, rating: ReviewRating, durationMs: number) => {
    if (busy) return;
    answer
      .mutateAsync({ id, rating, durationMs })
      .then(() => setDone((n) => n + 1))
      .catch((error: unknown) => toast.error(errorMessage(error)));
  };
  const undoLast = () => {
    if (busy) return;
    undo
      .mutateAsync()
      .then((result) => {
        if (result.card) {
          setDone((n) => Math.max(n - 1, 0));
          toast.success('Ultima risposta annullata.');
        } else {
          toast.info('Non c’è niente da annullare oggi.');
        }
      })
      .catch((error: unknown) => toast.error(errorMessage(error)));
  };

  if (!card) {
    return (
      <Card className="items-center gap-3 py-12 text-center">
        <CheckCircle2 className="size-10 text-success" aria-hidden />
        <h2 className="text-lg font-semibold">
          {queue.counts.total === 0 && done === 0 ? 'Niente da ripassare' : 'Hai finito per oggi'}
        </h2>
        <p className="qg-num max-w-md text-sm text-muted-foreground">
          {nextAt
            ? `Alcune schede in apprendimento tornano alle ${formatTime(new Date(nextAt))}: la pagina si aggiorna da sola.`
            : done > 0
              ? `Hai ripassato ${String(done)} ${done === 1 ? 'scheda' : 'schede'}. Torna domani.`
              : 'Crea le schede dalle voci delle categorie con il ripasso attivo.'}
        </p>
        <div className="flex gap-2">
          {done > 0 && (
            <Button variant="outline" onClick={undoLast} disabled={busy}>
              <Undo2 aria-hidden />
              Annulla l’ultima
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link to="/ripasso/schede">Vedi le schede</Link>
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Keyed by card: a new card starts hidden, with its own timer. */}
      <CardView
        key={card.id}
        card={card}
        busy={busy}
        onRate={(rating, durationMs) => rate(card.id, rating, durationMs)}
        onUndo={undoLast}
      />
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          {busy && <QGSaving className="mr-1.5" />}
          Ripassate in questa sessione: {done}
        </span>
        <Button variant="ghost" size="sm" onClick={undoLast} disabled={busy}>
          <Undo2 aria-hidden />
          Annulla l’ultima
        </Button>
      </div>
      <p className="hidden text-xs text-muted-foreground md:block">
        Tastiera: spazio per la risposta, 1–4 per valutare, Z per annullare.
      </p>
    </div>
  );
}

function CardView({
  card,
  busy,
  onRate,
  onUndo,
}: {
  card: ReviewQueue['cards'][number];
  busy: boolean;
  onRate: (rating: ReviewRating, durationMs: number) => void;
  onUndo: () => void;
}) {
  const [revealed, setRevealed] = useState(false);
  // Event timestamps and performance.now() share the same clock.
  const [shownAt] = useState(() => performance.now());
  const rate = (rating: ReviewRating, timeStamp: number) =>
    onRate(rating, Math.min(Math.max(Math.round(timeStamp - shownAt), 0), MAX_DURATION_MS));

  // Space/Enter shows the answer, 1-4 rate it, Z undoes.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (!revealed && (event.key === ' ' || event.key === 'Enter')) {
        event.preventDefault();
        setRevealed(true);
      } else if (revealed && ['1', '2', '3', '4'].includes(event.key)) {
        rate(Number(event.key) as ReviewRating, event.timeStamp);
      } else if (event.key === 'z' || event.key === 'Z') {
        onUndo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <>
      <Card className="min-h-64 gap-0 py-0">
        <CardContent className="space-y-6 p-6 text-lg leading-relaxed">
          <section aria-label="Domanda">
            <CardQuestion card={card} />
          </section>
          {revealed && (
            <section aria-label="Risposta" className="border-t pt-6">
              <CardAnswer card={card} />
            </section>
          )}
        </CardContent>
        <p className="border-t px-6 py-2 text-xs text-muted-foreground">
          Da{' '}
          <Link to={`/diario/${card.entryId}`} className="underline underline-offset-2">
            {card.entryTitle ?? 'una voce senza titolo'}
          </Link>
        </p>
      </Card>

      {revealed ? (
        <div
          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
          role="group"
          aria-label="Quanto la ricordavi?"
        >
          {REVIEW_RATINGS.map((rating) => (
            <button
              key={rating}
              type="button"
              disabled={busy}
              onClick={(event) => rate(rating, event.timeStamp)}
              className={cn(
                'flex flex-col items-center gap-0.5 rounded-lg border-2 px-3 py-2 transition-colors',
                'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60',
                RATING_STYLES[rating],
              )}
            >
              <span className="font-medium">{REVIEW_RATING_LABELS[rating]}</span>
              <span className="text-xs text-muted-foreground">
                {formatInterval(card.intervals[rating])}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <Button className="w-full" size="lg" onClick={() => setRevealed(true)}>
          Mostra la risposta
        </Button>
      )}
    </>
  );
}
