import { useEffect, useSyncExternalStore } from 'react';
import { streamQuoteEventSchema, type Quote } from '@qg/shared';

/**
 * The one Server-Sent Events connection of the app (GET /api/stream): live prices today, other
 * live data later. Opened once by the app shell; components read the latest values with hooks.
 * EventSource reconnects by itself (the server closes it every 15 minutes on purpose).
 */
class LiveStore {
  private source: EventSource | null = null;
  private users = 0;
  private quotes = new Map<string, Quote>();
  private version = 0;
  private readonly listeners = new Set<() => void>();
  connected = false;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getVersion = () => this.version;

  private emit(): void {
    this.version += 1;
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
      source.addEventListener('open', () => {
        this.connected = true;
        this.emit();
      });
      source.addEventListener('error', () => {
        this.connected = false;
        this.emit();
      });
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
        this.connected = false;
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
 * Re-renders on every live update.
 */
export function useLiveQuote(symbol: string, loaded: Quote | null | undefined): Quote | null {
  useSyncExternalStore(live.subscribe, live.getVersion);
  const streamed = live.quote(symbol);
  if (!streamed) return loaded ?? null;
  if (!loaded?.asOf || !streamed.asOf) return streamed;
  return Date.parse(streamed.asOf) >= Date.parse(loaded.asOf) ? streamed : loaded;
}

export function useLiveConnected(): boolean {
  useSyncExternalStore(live.subscribe, live.getVersion);
  return live.connected;
}
