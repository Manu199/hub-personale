import type { HistoryRange, SearchResult } from '@qg/shared';
import type { SocketLike } from '../src/integrations/market/finnhub';
import type {
  MarketDataProvider,
  ProviderCandles,
  ProviderHistory,
  ProviderQuote,
} from '../src/integrations/market/provider';

/** A market data provider with prices set by the test. `failing` simulates an outage. */
export class FakeMarketProvider implements MarketDataProvider {
  readonly name = 'yahoo' as const;
  readonly delayed = true;
  failing = false;
  readonly prices = new Map<string, Omit<ProviderQuote, 'symbol'>>();
  calls = 0;

  set(symbol: string, price: number, previousClose: number, currency = 'USD', name = symbol): void {
    this.prices.set(symbol, {
      price,
      previousClose,
      currency,
      marketState: 'open',
      time: Date.UTC(2026, 11, 1, 15),
      name,
      exchange: currency === 'EUR' ? 'Milan' : 'NasdaqGS',
    });
  }

  search(query: string): Promise<SearchResult[]> {
    if (this.failing) return Promise.reject(new Error('down'));
    return Promise.resolve(
      [...this.prices.entries()]
        .filter(([symbol, quote]) =>
          `${symbol} ${quote.name ?? ''}`.toLowerCase().includes(query.toLowerCase()),
        )
        .map(([symbol, quote]) => ({
          symbol,
          name: quote.name ?? symbol,
          exchange: quote.exchange ?? '',
          type: 'Equity',
        })),
    );
  }

  quotes(symbols: string[]): Promise<ProviderQuote[]> {
    this.calls += 1;
    if (this.failing) return Promise.reject(new Error('down'));
    return Promise.resolve(
      symbols.flatMap((symbol) => {
        const quote = this.prices.get(symbol);
        return quote ? [{ symbol, ...quote }] : [];
      }),
    );
  }

  history(symbol: string, range: HistoryRange): Promise<ProviderHistory> {
    if (this.failing) return Promise.reject(new Error('down'));
    const base = this.prices.get(symbol)?.price ?? 100;
    const count = range === '1d' ? 78 : 30;
    return Promise.resolve({
      currency: this.prices.get(symbol)?.currency ?? 'USD',
      points: Array.from({ length: count }, (_, index) => ({
        time: 1_796_000_000 + index * 300,
        close: base + index / 10,
        open: base + index / 10 - (index % 2 === 0 ? 0.3 : -0.3),
        high: base + index / 10 + 0.5,
        low: base + index / 10 - 0.5,
      })),
    });
  }

  /** Candles set by the test, oldest first; otherwise none. */
  readonly candles = new Map<string, ProviderCandles['candles']>();

  dailyCandles(symbol: string): Promise<ProviderCandles> {
    if (this.failing) return Promise.reject(new Error('down'));
    return Promise.resolve({
      currency: this.prices.get(symbol)?.currency ?? 'USD',
      candles: this.candles.get(symbol) ?? [],
    });
  }
}

/** A WebSocket the test drives: it records what QG sends and can deliver messages. */
export class FakeSocket implements SocketLike {
  readyState = 0;
  readonly sent: unknown[] = [];
  readonly url: string;
  private readonly listeners = new Map<string, ((event: { data: unknown }) => void)[]>();

  constructor(url: string) {
    this.url = url;
  }

  addEventListener(type: string, listener: (event: { data: unknown }) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  private fire(type: string, data?: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener({ data });
  }

  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }

  close(): void {
    this.readyState = 3;
    this.fire('close');
  }

  open(): void {
    this.readyState = 1;
    this.fire('open');
  }

  receive(message: object): void {
    this.fire('message', JSON.stringify(message));
  }
}
