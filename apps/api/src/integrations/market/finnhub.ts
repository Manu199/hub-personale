import type { FastifyBaseLogger } from 'fastify';
import type { HistoryRange, MarketState, SearchResult } from '@qg/shared';
import {
  UnknownSymbolError,
  type MarketDataProvider,
  type ProviderCandles,
  type ProviderHistory,
  type ProviderQuote,
} from './provider';

const REST_URL = 'https://finnhub.io/api/v1';
const WS_URL = 'wss://ws.finnhub.io';
/** Free plan: 60 calls a minute. One call every 1.1 s stays safely under it. */
const MIN_CALL_GAP_MS = 1100;
/** Free plan: real-time trades for at most 50 US symbols. */
export const STREAM_SYMBOLS_MAX = 50;
const REQUEST_TIMEOUT_MS = 10_000;

export class RateLimitedError extends Error {
  constructor() {
    super('Finnhub rate limit');
    this.name = 'RateLimitedError';
  }
}

/**
 * Finnhub REST (quotes, market status) for US stocks. History is not part of the free plan:
 * QG takes it from Yahoo. Calls go through a queue so the per-minute limit is never exceeded.
 * The API key stays on the server (it is in the URL, which is never logged).
 */
export class FinnhubProvider implements MarketDataProvider {
  readonly name = 'finnhub' as const;
  readonly delayed = false;
  private queue: Promise<unknown> = Promise.resolve();
  private lastCall = 0;
  private marketStatusCache: { at: number; state: MarketState } | null = null;

  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch,
    private readonly now: () => number = Date.now,
  ) {}

  private call<T>(path: string, params: Record<string, string>): Promise<T> {
    const run = async (): Promise<T> => {
      const wait = this.lastCall + MIN_CALL_GAP_MS - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      this.lastCall = Date.now();
      const query = new URLSearchParams({ ...params, token: this.apiKey });
      const response = await this.fetchImpl(`${REST_URL}${path}?${query.toString()}`, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.status === 429) throw new RateLimitedError();
      if (!response.ok) throw new Error(`Finnhub ${String(response.status)}`);
      return (await response.json()) as T;
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  async search(query: string): Promise<SearchResult[]> {
    const data = await this.call<{
      result?: { symbol: string; description: string; type: string }[];
    }>('/search', { q: query });
    return (data.result ?? []).map((item) => ({
      symbol: item.symbol.toUpperCase(),
      name: item.description,
      exchange: 'US',
      type: item.type,
    }));
  }

  /** Market status of the US exchanges, cached for 5 minutes. */
  async usMarketState(): Promise<MarketState> {
    if (this.marketStatusCache && this.now() - this.marketStatusCache.at < 5 * 60_000) {
      return this.marketStatusCache.state;
    }
    const data = await this.call<{ isOpen?: boolean; session?: string | null }>(
      '/stock/market-status',
      {
        exchange: 'US',
      },
    );
    const state: MarketState =
      data.session === 'pre-market'
        ? 'pre'
        : data.session === 'post-market'
          ? 'post'
          : data.isOpen
            ? 'open'
            : 'closed';
    this.marketStatusCache = { at: this.now(), state };
    return state;
  }

  async quotes(symbols: string[]): Promise<ProviderQuote[]> {
    const results: ProviderQuote[] = [];
    let state: MarketState | null = null;
    try {
      state = await this.usMarketState();
    } catch {
      // The calendar fills it in.
    }
    for (const symbol of symbols) {
      const data = await this.call<{ c?: number; pc?: number; t?: number }>('/quote', { symbol });
      if (!data.c && !data.t) throw new UnknownSymbolError(symbol);
      results.push({
        symbol,
        price: data.c ?? null,
        previousClose: data.pc ?? null,
        currency: 'USD',
        marketState: state,
        time: data.t ? data.t * 1000 : null,
        name: null,
        exchange: null,
      });
    }
    return results;
  }

  history(_symbol: string, _range: HistoryRange): Promise<ProviderHistory> {
    return Promise.reject(new Error('History is not available on the Finnhub free plan'));
  }

  dailyCandles(_symbol: string): Promise<ProviderCandles> {
    return Promise.reject(new Error('Candles are not available on the Finnhub free plan'));
  }
}

/** The parts of the WebSocket API used here (the global WebSocket of Node, or a test fake). */
export interface SocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  addEventListener(type: 'open' | 'close' | 'error', listener: () => void): void;
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
}
export type SocketFactory = (url: string) => SocketLike;

const OPEN = 1;
const RECONNECT_MIN_MS = 1_000;
const RECONNECT_MAX_MS = 60_000;
/** No message at all for this long (Finnhub pings regularly): the connection is dead. */
const IDLE_TIMEOUT_MS = 120_000;

/**
 * One WebSocket to Finnhub for real-time US trades, shared by every browser. Reconnects with
 * exponential backoff (1 s … 60 s, reset after a healthy connection) and re-subscribes.
 */
export class FinnhubStream {
  private socket: SocketLike | null = null;
  private wanted = new Set<string>();
  private attempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = true;
  connected = false;

  constructor(
    private readonly apiKey: string,
    private readonly createSocket: SocketFactory,
    private readonly onTrade: (symbol: string, price: number, time: number) => void,
    private readonly log: FastifyBaseLogger,
  ) {}

  /** Subscribes to exactly these symbols (the first 50). Opens or closes the socket as needed. */
  setSymbols(symbols: Iterable<string>): void {
    const next = new Set([...symbols].slice(0, STREAM_SYMBOLS_MAX));
    const previous = this.wanted;
    this.wanted = next;
    if (next.size === 0) {
      this.stop();
      return;
    }
    if (this.stopped) {
      this.stopped = false;
      this.connect();
      return;
    }
    if (this.socket?.readyState === OPEN) {
      for (const symbol of previous)
        if (!next.has(symbol)) this.send({ type: 'unsubscribe', symbol });
      for (const symbol of next)
        if (!previous.has(symbol)) this.send({ type: 'subscribe', symbol });
    }
  }

  stop(): void {
    this.stopped = true;
    this.connected = false;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.reconnectTimer = null;
    this.idleTimer = null;
    const socket = this.socket;
    this.socket = null;
    socket?.close();
  }

  private send(message: object): void {
    this.socket?.send(JSON.stringify(message));
  }

  private touch(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.log.warn('finnhub stream idle: reconnecting');
      this.socket?.close();
    }, IDLE_TIMEOUT_MS);
    this.idleTimer.unref();
  }

  private connect(): void {
    if (this.stopped) return;
    let socket: SocketLike;
    try {
      socket = this.createSocket(`${WS_URL}?token=${encodeURIComponent(this.apiKey)}`);
    } catch (error) {
      this.log.warn({ err: error }, 'finnhub stream could not open');
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;
    let healthyTimer: ReturnType<typeof setTimeout> | null = null;
    socket.addEventListener('open', () => {
      this.connected = true;
      for (const symbol of this.wanted) this.send({ type: 'subscribe', symbol });
      this.touch();
      // A connection that stays up for 30 s resets the backoff.
      healthyTimer = setTimeout(() => {
        this.attempt = 0;
      }, 30_000);
      healthyTimer.unref();
    });
    socket.addEventListener('message', (event) => {
      this.touch();
      let message: unknown;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const typed = message as {
        type?: string;
        data?: { s?: string; p?: number; t?: number }[];
        msg?: string;
      };
      if (typed.type === 'trade') {
        for (const trade of typed.data ?? []) {
          if (trade.s && typeof trade.p === 'number')
            this.onTrade(trade.s, trade.p, trade.t ?? Date.now());
        }
      } else if (typed.type === 'error') {
        this.log.warn({ finnhub: typed.msg }, 'finnhub stream error message');
      }
    });
    socket.addEventListener('error', () => {
      // A "close" event follows.
    });
    socket.addEventListener('close', () => {
      if (healthyTimer) clearTimeout(healthyTimer);
      if (this.socket !== socket) return;
      this.connected = false;
      this.socket = null;
      this.scheduleReconnect();
    });
  }

  /** Delay before the next attempt: 1 s, 2 s, 4 s… up to 60 s. */
  nextDelay(): number {
    return Math.min(RECONNECT_MAX_MS, RECONNECT_MIN_MS * 2 ** this.attempt);
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer) return;
    const delay = this.nextDelay();
    this.attempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
    this.reconnectTimer.unref();
  }
}
