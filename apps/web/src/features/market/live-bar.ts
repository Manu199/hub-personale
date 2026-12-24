import { commodityFor, type HistoryRange, type Quote } from '@qg/shared';

/** One bar of a chart; `time` in UTC seconds. */
export interface Bar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

const DAY = 86_400;

/** Which bar a moment belongs to: 5 minutes, 15 minutes, a day or a week, like the history. */
function slotOf(range: HistoryRange, time: number): number {
  if (range === '1d') return Math.floor(time / 300);
  if (range === '5d') return Math.floor(time / 900);
  const day = Math.floor(time / DAY);
  // 1 January 1970 was a Thursday: weeks start on Monday.
  return range === '5y' ? Math.floor((day + 3) / 7) : day;
}

/**
 * The bar being drawn after a new price: the last one grows, or a new one starts when its time is
 * over. Null when the price is older than the bar.
 */
export function liveBar(last: Bar, range: HistoryRange, price: number, time: number): Bar | null {
  if (time < last.time) return null;
  if (slotOf(range, time) === slotOf(range, last.time)) {
    return {
      ...last,
      high: Math.max(last.high, price),
      low: Math.min(last.low, price),
      close: price,
    };
  }
  const start = range === '1d' ? time - (time % 300) : range === '5d' ? time - (time % 900) : time;
  return { time: start, open: price, high: price, low: price, close: price };
}

/** A spot metal: its charts are the future's, another price. */
export function isSpot(quote: Quote): boolean {
  return quote.provider === 'finnhub' && commodityFor(quote.symbol) !== undefined;
}

/** Today's small chart up to the current price. */
export function liveSparkline(points: number[] | undefined, quote: Quote | null) {
  if (!points || quote?.marketState !== 'open' || quote.price === null || quote.stale)
    return points;
  return isSpot(quote) ? points : [...points, quote.price];
}
