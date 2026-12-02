import { Clock, Radio, TriangleAlert } from 'lucide-react';
import type { Quote } from '@qg/shared';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { formatChange, formatPercent, formatPrice } from './format';
import { STATE_LABELS, changeClass } from './style';

export function PriceChange({ quote, className }: { quote: Quote | null; className?: string }) {
  if (quote?.change === null || quote?.change === undefined) {
    return <span className={cn('text-muted-foreground', className)}>—</span>;
  }
  return (
    <span className={cn('tabular-nums', changeClass(quote.change), className)}>
      {formatChange(quote.change)} ({formatPercent(quote.changePercent)})
    </span>
  );
}

export function QuotePrice({ quote, className }: { quote: Quote | null; className?: string }) {
  return (
    <span className={cn('font-semibold tabular-nums', className)}>
      {quote?.price === null || quote?.price === undefined
        ? '—'
        : formatPrice(quote.price, quote.currency)}
    </span>
  );
}

/** Real time / delayed / not updated, plus the market state and the provider. */
export function QuoteBadges({
  quote,
  showProvider = false,
}: {
  quote: Quote | null;
  showProvider?: boolean;
}) {
  if (!quote) return null;
  return (
    <span className="flex flex-wrap items-center gap-1">
      {quote.stale ? (
        <Badge
          variant="outline"
          className="gap-1 border-amber-500/50 text-amber-700 dark:text-amber-400"
        >
          <TriangleAlert className="size-3" aria-hidden />
          Non aggiornato
        </Badge>
      ) : quote.delayed ? (
        <Badge variant="outline" className="gap-1">
          <Clock className="size-3" aria-hidden />
          Ritardato
        </Badge>
      ) : (
        <Badge
          variant="outline"
          className="gap-1 border-emerald-500/50 text-emerald-700 dark:text-emerald-400"
        >
          <Radio className="size-3" aria-hidden />
          Tempo reale
        </Badge>
      )}
      <Badge variant="secondary">{STATE_LABELS[quote.marketState]}</Badge>
      {showProvider && (
        <span className="text-xs text-muted-foreground">
          Fonte: {quote.provider === 'finnhub' ? 'Finnhub' : 'Yahoo Finance'}
        </span>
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
        up === null ? 'text-muted-foreground' : up ? 'text-emerald-500' : 'text-red-500',
      )}
      role="img"
      aria-label={label}
    >
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

export function Disclaimer() {
  return (
    <p className="text-xs text-muted-foreground">
      Dati solo a scopo informativo, non costituiscono consulenza finanziaria. Le quotazioni di
      Yahoo Finance sono ritardate di circa 15 minuti.
    </p>
  );
}
