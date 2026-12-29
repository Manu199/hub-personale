import { useEffect, useSyncExternalStore } from 'react';
import { streamQuoteEventSchema, type Quote, type WatchlistItem } from '@qg/shared';

/**
 * The one Server-Sent Events connection of the app (GET /api/stream): live prices today, other
 * live data later. Opened once by the app shell; components read the latest values with hooks.
 * EventSource reconnects by itself (the server closes it every 15 minutes on purpose).
 */
class LiveStore {
  private source: EventSource | null = null;
  private users = 0;
  private quotes = new Map<string, Quote>();
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  quote(symbol: string): Quote | undefined {
    return this.quotes.get(symbol);
  }

  /** Opens the stream while at least one component needs it. */
  retain(): () => void {
    this.users += 1;
    if (!this.source && typeof EventSource !== 'undefined') {
      const source = new EventSource('/api/stream', { withCredentials: true });
      this.source = source;
      source.addEventListener('quotes', (event) => {
        const parsed = streamQuoteEventSchema.safeParse(JSON.parse(String(event.data)));
        if (!parsed.success) return;
        for (const quote of parsed.data.quotes) this.quotes.set(quote.symbol, quote);
        this.emit();
      });
    }
    return () => {
      this.users -= 1;
      if (this.users === 0) {
        this.source?.close();
        this.source = null;
      }
    };
  }

  /** Forgets everything (logout). */
  reset(): void {
    this.quotes = new Map();
    this.emit();
  }
}

export const live = new LiveStore();

/** Keeps the stream open while mounted (the app shell does it for every logged-in page). */
export function useLiveConnection(): void {
  useEffect(() => live.retain(), []);
}

/**
 * The freshest quote: the live one if it is newer than the one loaded with the page.
 * Re-renders only when this symbol moves: live updates come up to four times a second.
 */
export function useLiveQuote(symbol: string, loaded: Quote | null | undefined): Quote | null {
  const streamed = useSyncExternalStore(live.subscribe, () => live.quote(symbol));
  return freshest(streamed, loaded);
}

function freshest(streamed: Quote | undefined, loaded: Quote | null | undefined): Quote | null {
  if (!streamed) return loaded ?? null;
  if (!loaded?.asOf || !streamed.asOf) return streamed;
  return Date.parse(streamed.asOf) >= Date.parse(loaded.asOf) ? streamed : loaded;
}

/** How the list is doing today. Re-renders only when these figures change, not at every price. */
export function useLiveMoves(items: readonly WatchlistItem[]) {
  const text = useSyncExternalStore(live.subscribe, () => {
    let known = 0;
    let up = 0;
    let best = '';
    let bestPercent = 0;
    for (const item of items) {
      const percent = freshest(live.quote(item.symbol), item.quote)?.changePercent ?? null;
      if (percent === null) continue;
      known += 1;
      if (percent > 0) up += 1;
      if (percent > bestPercent) {
        best = item.symbol;
        bestPercent = percent;
      }
    }
    return [known, up, bestPercent.toFixed(2), best].join('|');
  });
  const [known, up, bestPercent, ...best] = text.split('|');
  return {
    known: Number(known),
    up: Number(up),
    bestPercent: Number(bestPercent),
    best: best.join('|'),
  };
}
