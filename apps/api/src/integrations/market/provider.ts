import type { HistoryRange, MarketState, ProviderName, SearchResult } from '@qg/shared';

/** A price as a provider returns it, before QG adds change, staleness and its own state. */
export interface ProviderQuote {
  symbol: string;
  price: number | null;
  previousClose: number | null;
  currency: string | null;
  /** null: the provider does not say (QG falls back to its exchange calendar). */
  marketState: MarketState | null;
  /** Time of the price (ms). */
  time: number | null;
  name: string | null;
  exchange: string | null;
}

export interface ProviderHistory {
  currency: string | null;
  /** UTC seconds, ascending. */
  points: { time: number; close: number; open?: number; high?: number; low?: number }[];
}

/** Daily candles of closed sessions only (the one in progress is left out), oldest first. */
export interface ProviderCandles {
  currency: string | null;
  candles: { date: string; open: number; high: number; low: number; close: number }[];
}

/**
 * The common shape of market data sources (Finnhub, Yahoo). Every method may throw: callers
 * keep showing the last known price and mark it stale.
 */
export interface MarketDataProvider {
  readonly name: ProviderName;
  /** Whether its prices are delayed (shown as a "ritardato" badge). */
  readonly delayed: boolean;
  search(query: string): Promise<SearchResult[]>;
  quotes(symbols: string[]): Promise<ProviderQuote[]>;
  history(symbol: string, range: HistoryRange): Promise<ProviderHistory>;
  /** The last closed daily sessions (about three weeks). */
  dailyCandles(symbol: string): Promise<ProviderCandles>;
}

/** Thrown for a symbol the provider does not know. */
export class UnknownSymbolError extends Error {
  constructor(symbol: string) {
    super(`Unknown symbol ${symbol}`);
    this.name = 'UnknownSymbolError';
  }
}
