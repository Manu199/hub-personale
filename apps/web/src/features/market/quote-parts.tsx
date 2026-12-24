import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import type { Quote } from '@qg/shared';
import { QGLive } from '@/components/qg-motion';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { formatChange, formatPercent, formatPrice } from './format';
import { STATE_LABELS, changeClass } from './style';

export function PriceChange({ quote, className }: { quote: Quote | null; className?: string }) {
  if (quote?.change === null || quote?.change === undefined) {
    return <span className={cn('text-muted-foreground', className)}>—</span>;
  }
  return (
    <span className={cn('qg-num', changeClass(quote.change), className)}>
      {formatChange(quote.change)} ({formatPercent(quote.changePercent)})
    </span>
  );
}

/** Moves closer than this do not roll the number in: it would never stand still to be read. */
const QUICK_MS = 1_000;

/** The price: a green or red flash and the new number rolling in every time it moves. */
export function QuotePrice({ quote, className }: { quote: Quote | null; className?: string }) {
  const price = quote?.price ?? null;
  const time = quote?.asOf ? Date.parse(quote.asOf) : 0;
  const [shown, setShown] = useState(price);
  const [move, setMove] = useState<{
    up: boolean;
    count: number;
    time: number;
    quick: boolean;
  } | null>(null);
  if (price !== shown) {
    // Adjusting state while rendering: the change is seen in the same render.
    setShown(price);
    if (price !== null && shown !== null) {
      setMove({
        up: price > shown,
        count: (move?.count ?? 0) + 1,
        time,
        quick: move !== null && time - move.time < QUICK_MS,
      });
    }
  }
  return (
    <span
      // A new key restarts the animation on every move.
      key={move?.count ?? 0}
      className={cn(
        'qg-tick font-semibold qg-num',
        move && (move.up ? 'is-up' : 'is-down'),
        move?.quick && 'is-quick',
        className,
      )}
    >
      <span className="qg-tick-value">
        {price === null ? '—' : formatPrice(price, quote?.currency ?? null)}
      </span>
    </span>
  );
}

/** Real time or delayed, the market state and the provider; only a stale price gets a badge. */
export function QuoteState({
  quote,
  showProvider = false,
}: {
  quote: Quote | null;
  showProvider?: boolean;
}) {
  if (!quote) return null;
  return (
    <span className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
      {quote.stale ? (
        <Badge variant="outline" className="gap-1 border-warning/50 bg-card text-warning">
          <TriangleAlert className="size-3" aria-hidden />
          Non aggiornato
        </Badge>
      ) : (
        <span className="inline-flex items-center gap-1.5">
          {/* It pulses only while prices really move: live provider, market open. */}
          <QGLive live={!quote.delayed && quote.marketState !== 'closed'} />
          {quote.delayed ? 'Ritardato' : 'Tempo reale'}
        </span>
      )}
      <span aria-hidden>·</span>
      <span>{STATE_LABELS[quote.marketState]}</span>
      {showProvider && (
        <>
          <span aria-hidden>·</span>
          <span>{quote.provider === 'finnhub' ? 'Finnhub' : 'Yahoo Finance'}</span>
        </>
      )}
    </span>
  );
}

/** A tiny line chart of today's prices (no axes), coloured like the day's change. */
export function Sparkline({
  points,
  up,
  label,
}: {
  points: number[] | undefined;
  up: boolean | null;
  label: string;
}) {
  if (!points || points.length < 2) return <span className="block h-8 w-24" aria-hidden />;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const width = 96;
  const height = 32;
  const path = points
    .map((value, index) => {
      const x = (index / (points.length - 1)) * width;
      const y = height - 2 - ((value - min) / span) * (height - 4);
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      className={cn(
        'h-8 w-24',
        up === null ? 'text-muted-foreground' : up ? 'text-success' : 'text-destructive',
      )}
      role="img"
      aria-label={label}
    >
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        pathLength={1}
        className="qg-draw"
      />
    </svg>
  );
}

export function Disclaimer() {
  return (
    <p className="text-xs text-muted-foreground">
      Solo a scopo informativo, non costituiscono consulenza finanziaria. I prezzi di Yahoo Finance
      hanno circa 15 minuti di ritardo.
    </p>
  );
}
