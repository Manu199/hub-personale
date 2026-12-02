import type { MarketState } from '@qg/shared';

export const STATE_LABELS: Record<MarketState, string> = {
  open: 'Aperto',
  pre: 'Pre-market',
  post: 'After-hours',
  closed: 'Chiuso',
};

/** Green up, red down, neutral at zero or unknown. */
export function changeClass(value: number | null | undefined): string {
  if (value === null || value === undefined || value === 0) return 'text-muted-foreground';
  return value > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400';
}
