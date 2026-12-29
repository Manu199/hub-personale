import type { ReactNode } from 'react';
import { formatEuro } from '@qg/shared';
import { Sensitive } from '@/components/sensitive';
import { cn } from '@/lib/utils';

/**
 * Figures told in a sentence (owner's choice, from two videos): muted words, the facts in
 * <strong>. One or two sentences at most; every amount goes in <Sensitive> as usual.
 */
export function Story({ large = false, children }: { large?: boolean; children: ReactNode }) {
  return (
    <p
      className={cn(
        'qg-num text-pretty text-muted-foreground [&_strong]:font-semibold [&_strong]:text-foreground',
        large ? 'text-xl leading-snug' : 'text-sm',
      )}
    >
      {children}
    </p>
  );
}

/** «12,00 € in meno di novembre», «come novembre»: the difference, never a bare sign. */
export function EuroDifference({
  cents,
  than,
  of = `di ${than}`,
}: {
  cents: number;
  than: string;
  /** «di» joined to the article, when `than` has one. */
  of?: string;
}) {
  if (cents === 0) return <>come {than}</>;
  return (
    <>
      <strong>
        <Sensitive>{formatEuro(Math.abs(cents))}</Sensitive> in {cents > 0 ? 'più' : 'meno'}
      </strong>{' '}
      {of}
    </>
  );
}

export interface ComparedBar {
  key: string;
  label: string;
  value: number;
  previous: number;
  /** Read by screen readers instead of the bars; hidden with the sensitive data. */
  text: string;
}

/** Small pairs of bars: now in colour, before in grey, on the same scale. */
export function PairBars({ bars, label }: { bars: readonly ComparedBar[]; label: string }) {
  const max = Math.max(1, ...bars.flatMap((bar) => [bar.value, bar.previous]));
  const height = (value: number) => ({
    height: `${String((value / max) * 100)}%`,
    minHeight: value > 0 ? 2 : 0,
  });
  return (
    <ol className="flex gap-2" aria-label={label}>
      {bars.map((bar) => (
        <li key={bar.key} className="min-w-0 flex-1">
          <span className="sr-only">
            <Sensitive>{bar.text}</Sensitive>
          </span>
          <span
            className="flex h-14 items-end justify-center gap-0.5 border-b privacy:blur-sm"
            aria-hidden
          >
            <span
              className="w-full max-w-3 rounded-t-sm bg-muted-foreground/40"
              style={height(bar.previous)}
            />
            <span className="w-full max-w-3 rounded-t-sm bg-primary" style={height(bar.value)} />
          </span>
          <span
            className="mt-1 block truncate text-center text-xs text-muted-foreground"
            aria-hidden
          >
            {bar.label}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** What the two colours of the bars mean. */
export function BarsLegend({ now, before }: { now: string; before: string }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <span className="h-2 w-4 rounded-full bg-primary" aria-hidden /> {now}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-2 w-4 rounded-full bg-muted-foreground/40" aria-hidden /> {before}
      </span>
    </p>
  );
}

/** One row of a list with its amount before: a thick bar and a thin grey one under it. */
export function DoubleBar({
  value,
  previous,
  max,
}: {
  value: number;
  previous: number;
  max: number;
}) {
  const width = (part: number) => ({ width: `${String((part / Math.max(1, max)) * 100)}%` });
  return (
    <div className="space-y-0.5 privacy:blur-sm" aria-hidden>
      <div className="h-2 rounded-full bg-muted">
        <div className="h-2 rounded-full bg-primary" style={width(value)} />
      </div>
      <div className="h-1 rounded-full bg-muted">
        <div className="h-1 rounded-full bg-muted-foreground/40" style={width(previous)} />
      </div>
    </div>
  );
}
