import { EventEmitter } from 'node:events';
import type { FastifyBaseLogger } from 'fastify';
import type {
  History,
  HistoryRange,
  MarketStatus,
  NewsItem,
  PatternScan,
  ProviderName,
  Quote,
  SearchResult,
  SymbolPatterns,
  WatchlistItem,
} from '@qg/shared';
import { PATTERN_CANDLES, commodityFor, scanCandlePatterns, searchCommodities } from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { AppError } from '../../lib/errors';
import {
  EXCHANGE_IDS,
  exchangeFor,
  exchangeLabel,
  exchangeStatus,
} from '../../integrations/market/calendar';
import type { FinnhubProvider, FinnhubStream } from '../../integrations/market/finnhub';
import type { NewsClient } from '../../integrations/market/news';
import { liveKindFor, liveSymbolFor, spotSession, spotState } from '../../integrations/market/spot';
import {
  UnknownSymbolError,
  type MarketDataProvider,
  type ProviderQuote,
} from '../../integrations/market/provider';

interface SnapshotRow {
  symbol: string;
  price: number | null;
  previous_close: number | null;
  currency: string | null;
  market_state: Quote['marketState'];
  provider: ProviderName;
  delayed: number;
  as_of: number | null;
}

interface WatchlistRow {
  symbol: string;
  name: string;
  exchange: string;
  currency: string;
  sort_order: number;
}

/** Finnhub REST is only used to refresh previous close and state; prices come from the stream. */
const FINNHUB_REST_EVERY_MS = 5 * 60_000;
const SPARKLINE_TTL_MS = 5 * 60_000;
const HISTORY_TTL_MS = 60_000;
const NEWS_TTL_MS = 10 * 60_000;
/** Closed sessions change once a day: the scan is cached for a quarter of an hour. */
const PATTERNS_TTL_MS = 15 * 60_000;
/** Symbols asked to Yahoo at the same time while scanning the list. */
const SCAN_CONCURRENCY = 4;
/** Real-time updates are grouped and pushed to the browsers at most four times a second. */
const EMIT_EVERY_MS = 250;
/** While someone has a page open, delayed prices are fetched this often instead of every minute. */
const VIEWER_REFRESH_MS = 15_000;
/** A streamed price older than this no longer wins over a polled one. */
const STREAM_FRESH_MS = 120_000;

const round = (value: number, digits = 6) => Number(value.toFixed(digits));

/**
 * Prices for everything QG follows (watchlist, portfolio, alerts). With a Finnhub key, the single
 * Finnhub WebSocket gives real-time US trades (previous close from its REST API), commodities
 * as OANDA spot prices (previous close recorded by QG at the 17:00 New York rollover) and crypto
 * as Binance trades (previous close from Yahoo). Everything else, and everything without a key:
 * Yahoo, polled every minute (every 15 s while a page is open) and marked delayed.
 * The last price of every symbol is saved, so it survives restarts and provider outages
 * (shown as "stale"). Updates are emitted as `quotes` events for the SSE stream and alerts.
 */
export class MarketService {
  readonly events = new EventEmitter();
  private readonly quotes = new Map<string, Quote>();
  private readonly dirty = new Set<string>();
  private readonly pending = new Set<string>();
  private readonly lastFinnhubRest = new Map<string, number>();
  private readonly sparkCache = new Map<string, { at: number; points: number[] }>();
  private readonly historyCache = new Map<string, { at: number; history: History }>();
  private readonly newsCache = new Map<string, { at: number; news: NewsItem[] }>();
  private readonly patternsCache = new Map<string, { at: number; patterns: SymbolPatterns }>();
  private emitTimer: ReturnType<typeof setTimeout> | null = null;
  /** Finnhub stream symbol → QG symbol ("OANDA:XAU_USD" → "GC=F"). */
  private liveSymbols = new Map<string, string>();
  private viewers = 0;
  private viewerTimer: ReturnType<typeof setInterval> | null = null;
  private refreshing: Promise<void> | null = null;

  constructor(
    private readonly deps: {
      database: DatabaseHandle;
      yahoo: MarketDataProvider;
      finnhub: FinnhubProvider | null;
      stream: FinnhubStream | null;
      news: NewsClient;
      log: FastifyBaseLogger;
      now: () => number;
    },
  ) {
    this.events.setMaxListeners(100);
    for (const row of this.sqlite.prepare('SELECT * FROM quote_snapshots').all() as SnapshotRow[]) {
      this.quotes.set(row.symbol, this.fromSnapshot(row));
    }
  }

  private get sqlite() {
    return this.deps.database.sqlite;
  }

  get realtime(): boolean {
    return this.deps.stream?.connected ?? false;
  }

  private fromSnapshot(row: SnapshotRow): Quote {
    return this.makeQuote({
      symbol: row.symbol,
      price: row.price,
      previousClose: row.previous_close,
      currency: row.currency,
      marketState: row.market_state,
      provider: row.provider,
      delayed: row.delayed === 1,
      time: row.as_of,
      // Until a provider confirms it, a saved price is old news.
      stale: true,
    });
  }

  private makeQuote(input: {
    symbol: string;
    price: number | null;
    previousClose: number | null;
    currency: string | null;
    marketState: Quote['marketState'] | null;
    provider: ProviderName;
    delayed: boolean;
    time: number | null;
    stale: boolean;
  }): Quote {
    const change =
      input.price !== null && input.previousClose !== null
        ? round(input.price - input.previousClose)
        : null;
    const changePercent =
      change !== null && input.previousClose
        ? round((change / input.previousClose) * 100, 4)
        : null;
    const exchange = exchangeFor(input.symbol);
    return {
      symbol: input.symbol,
      price: input.price,
      previousClose: input.previousClose,
      change,
      changePercent,
      currency: input.currency,
      marketState: this.stateOf(input.symbol, exchange, input.marketState),
      provider: input.provider,
      delayed: input.delayed,
      asOf: input.time === null ? null : new Date(input.time).toISOString(),
      stale: input.stale,
    };
  }

  /** The provider's word, but no pre-market or after-hours where the exchange has none. */
  private stateOf(
    symbol: string,
    exchange: ReturnType<typeof exchangeFor>,
    given: Quote['marketState'] | null,
  ): Quote['marketState'] {
    const byClock = this.defaultState(symbol, exchange);
    if (given === null) return byClock;
    return exchange && (given === 'pre' || given === 'post') && byClock === 'closed'
      ? 'closed'
      : given;
  }

  private defaultState(
    symbol: string,
    exchange: ReturnType<typeof exchangeFor>,
  ): Quote['marketState'] {
    if (exchange) return exchangeStatus(exchange, this.deps.now()).state;
    const kind = liveKindFor(symbol);
    if (kind === 'crypto') return 'open';
    if (kind === 'spot') return spotState(this.deps.now());
    return 'closed';
  }

  /** Commodities priced as real-time spot (needs the Finnhub stream; else Yahoo futures). */
  private isSpot(symbol: string): boolean {
    return this.deps.stream !== null && liveKindFor(symbol) === 'spot';
  }

  /** The Finnhub stream symbol giving this symbol's real-time price, if any. */
  private liveSymbol(symbol: string): string | null {
    if (!this.deps.stream) return null;
    return this.providerFor(symbol) === 'finnhub' ? symbol : liveSymbolFor(symbol);
  }

  /** Subscribes the stream to every tracked symbol that has a real-time source. */
  private syncStream(symbols = this.trackedSymbols()): void {
    if (!this.deps.stream) return;
    const next = new Map<string, string>();
    for (const symbol of symbols) {
      const live = this.liveSymbol(symbol);
      if (live) next.set(live, symbol);
    }
    this.liveSymbols = next;
    this.deps.stream.setSymbols(next.keys());
  }

  /** The current quote if it came from the stream recently enough to trust its price. */
  private freshStreamed(symbol: string): (Quote & { price: number; asOf: string }) | null {
    const current = this.quotes.get(symbol);
    if (
      current?.provider !== 'finnhub' ||
      current.stale ||
      current.price === null ||
      current.asOf === null ||
      this.deps.now() - Date.parse(current.asOf) > STREAM_FRESH_MS
    ) {
      return null;
    }
    return { ...current, price: current.price, asOf: current.asOf };
  }

  /** Real time through Finnhub for US listings when a key is configured, otherwise Yahoo. */
  providerFor(symbol: string): ProviderName {
    return this.deps.finnhub && exchangeFor(symbol) === 'US' && !symbol.includes('.')
      ? 'finnhub'
      : 'yahoo';
  }

  quote(symbol: string): Quote | null {
    return this.quotes.get(symbol) ?? null;
  }

  /** Every symbol QG has a reason to price. */
  trackedSymbols(): string[] {
    const rows = this.sqlite
      .prepare(
        `SELECT symbol FROM watchlist UNION SELECT symbol FROM positions
         UNION SELECT symbol FROM price_alerts WHERE active = 1`,
      )
      .all() as { symbol: string }[];
    return rows.map((row) => row.symbol);
  }

  allQuotes(): Quote[] {
    const tracked = new Set(this.trackedSymbols());
    return [...this.quotes.values()].filter((quote) => tracked.has(quote.symbol));
  }

  // --- Updates ------------------------------------------------------------------------------

  private apply(
    provider: MarketDataProvider['name'],
    source: ProviderQuote,
    delayed: boolean,
  ): void {
    const quote = this.makeQuote({
      symbol: source.symbol,
      price: source.price,
      previousClose: source.previousClose,
      currency: source.currency ?? this.quotes.get(source.symbol)?.currency ?? null,
      marketState: source.marketState,
      provider,
      delayed,
      time: source.time,
      stale: false,
    });
    this.quotes.set(quote.symbol, quote);
    this.dirty.add(quote.symbol);
    this.queueEmit(quote.symbol);
  }

  /**
   * A REST quote can be older than the last streamed trade: keep the streamed price and take
   * only the previous close and market state from REST.
   */
  private preferStreamed(rest: ProviderQuote): ProviderQuote {
    const current = this.quotes.get(rest.symbol);
    if (
      current?.provider !== 'finnhub' ||
      current.stale ||
      current.asOf === null ||
      current.price === null
    ) {
      return rest;
    }
    const streamedAt = Date.parse(current.asOf);
    return rest.time !== null && streamedAt > rest.time
      ? { ...rest, price: current.price, time: streamedAt }
      : rest;
  }

  /** A real-time trade from the Finnhub stream (its symbol: "AAPL", "OANDA:XAU_USD"…). */
  onTrade(liveSymbol: string, price: number, time: number): void {
    const symbol = this.liveSymbols.get(liveSymbol) ?? liveSymbol;
    const current = this.quotes.get(symbol);
    const kind = liveKindFor(symbol);
    let previousClose = current?.previousClose ?? null;
    let marketState = current?.marketState ?? null;
    if (kind === 'spot') {
      // No source gives a spot close for free: the last price of the previous trading day is it.
      const streamed = current?.provider === 'finnhub' && current.asOf !== null ? current : null;
      previousClose = streamed?.previousClose ?? null;
      if (streamed?.asOf && spotSession(Date.parse(streamed.asOf)) !== spotSession(time)) {
        previousClose = streamed.price;
      }
      marketState = 'open';
    } else if (kind === 'crypto') {
      marketState = 'open';
    }
    const quote = this.makeQuote({
      symbol,
      price,
      previousClose,
      currency: current?.currency ?? 'USD',
      marketState,
      provider: 'finnhub',
      delayed: false,
      time,
      stale: false,
    });
    this.quotes.set(symbol, quote);
    this.dirty.add(symbol);
    this.queueEmit(symbol);
  }

  private markStale(symbols: string[]): void {
    for (const symbol of symbols) {
      const quote = this.quotes.get(symbol);
      if (quote && !quote.stale) {
        this.quotes.set(symbol, { ...quote, stale: true });
        this.queueEmit(symbol);
      }
    }
  }

  private queueEmit(symbol: string): void {
    this.pending.add(symbol);
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.flush();
    }, EMIT_EVERY_MS);
    this.emitTimer.unref();
  }

  /** Sends the grouped updates now (tests call it instead of waiting). */
  flush(): void {
    if (this.emitTimer) clearTimeout(this.emitTimer);
    this.emitTimer = null;
    const quotes = [...this.pending]
      .map((symbol) => this.quotes.get(symbol))
      .filter((quote): quote is Quote => quote !== undefined);
    this.pending.clear();
    if (quotes.length > 0) this.events.emit('quotes', quotes);
  }

  /**
   * Keeps delayed prices moving every 15 s while at least one page listens to the live stream.
   * Returns the function to call when that page goes away.
   */
  watch(): () => void {
    this.viewers += 1;
    if (!this.viewerTimer) {
      this.viewerTimer = setInterval(() => {
        this.refresh().catch((error: unknown) => {
          this.deps.log.warn({ err: error }, 'market refresh failed');
        });
      }, VIEWER_REFRESH_MS);
      this.viewerTimer.unref();
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.viewers -= 1;
      if (this.viewers === 0 && this.viewerTimer) {
        clearInterval(this.viewerTimer);
        this.viewerTimer = null;
      }
    };
  }

  /**
   * Scheduled every minute (and every 15 s while a page is open): polls the providers for every
   * tracked symbol, keeps the Finnhub stream subscribed to the right symbols, and saves changed
   * prices. Overlapping calls share the run in progress.
   */
  refresh(): Promise<void> {
    this.refreshing ??= this.runRefresh().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private async runRefresh(): Promise<void> {
    const symbols = this.trackedSymbols();
    const now = this.deps.now();
    const viaFinnhub = symbols.filter((symbol) => this.providerFor(symbol) === 'finnhub');
    // Spot commodities come only from the stream: a Yahoo future is a different price.
    const viaStreamOnly = symbols.filter((symbol) => this.isSpot(symbol));
    const viaYahoo = symbols.filter(
      (symbol) => this.providerFor(symbol) === 'yahoo' && !this.isSpot(symbol),
    );
    this.syncStream(symbols);
    if (!this.realtime) this.markStale(viaStreamOnly);
    // No trades over the weekend: the state follows the clock, not the last trade.
    for (const symbol of viaStreamOnly) {
      const quote = this.quotes.get(symbol);
      const state = spotState(now);
      if (quote && !quote.stale && quote.marketState !== state) {
        this.quotes.set(symbol, { ...quote, marketState: state });
        this.queueEmit(symbol);
      }
    }

    // Finnhub REST only every few minutes per symbol (60 calls a minute on the free plan);
    // without a live stream, fall back to Yahoo so prices keep moving.
    const finnhubDue = viaFinnhub.filter(
      (symbol) => now - (this.lastFinnhubRest.get(symbol) ?? 0) >= FINNHUB_REST_EVERY_MS,
    );
    if (this.deps.finnhub && finnhubDue.length > 0) {
      for (const symbol of finnhubDue) {
        try {
          const [quote] = await this.deps.finnhub.quotes([symbol]);
          if (quote) {
            this.apply('finnhub', this.preferStreamed(quote), false);
            this.lastFinnhubRest.set(symbol, now);
          }
        } catch (error) {
          if (!(error instanceof UnknownSymbolError)) {
            this.deps.log.warn({ err: error, symbol }, 'finnhub quote failed: using yahoo');
          }
          viaYahoo.push(symbol);
        }
      }
    }
    if (!this.realtime) {
      for (const symbol of viaFinnhub)
        if (!viaYahoo.includes(symbol) && !finnhubDue.includes(symbol)) viaYahoo.push(symbol);
    }

    if (viaYahoo.length > 0) {
      try {
        const quotes = await this.deps.yahoo.quotes(viaYahoo);
        const got = new Set(quotes.map((quote) => quote.symbol));
        for (const quote of quotes) {
          // Crypto streamed from Binance: Yahoo only brings the previous close.
          const streamed = liveKindFor(quote.symbol) ? this.freshStreamed(quote.symbol) : null;
          if (streamed) {
            this.apply(
              'finnhub',
              { ...quote, price: streamed.price, time: Date.parse(streamed.asOf) },
              false,
            );
          } else {
            this.apply('yahoo', quote, true);
          }
        }
        this.markStale(viaYahoo.filter((symbol) => !got.has(symbol)));
      } catch (error) {
        this.deps.log.warn({ err: error }, 'yahoo quotes failed');
        this.markStale(viaYahoo);
      }
    }
    this.persist();
    this.flush();
  }

  /** Saves the prices that changed since the last save. */
  persist(): void {
    if (this.dirty.size === 0) return;
    const upsert = this.sqlite.prepare(
      `INSERT INTO quote_snapshots (symbol, price, previous_close, currency, market_state, provider, delayed, as_of, updated_at)
       VALUES (@symbol, @price, @previousClose, @currency, @marketState, @provider, @delayed, @asOf, @now)
       ON CONFLICT (symbol) DO UPDATE SET price = @price, previous_close = @previousClose, currency = @currency,
         market_state = @marketState, provider = @provider, delayed = @delayed, as_of = @asOf, updated_at = @now`,
    );
    const now = this.deps.now();
    this.sqlite.transaction(() => {
      for (const symbol of this.dirty) {
        const quote = this.quotes.get(symbol);
        if (!quote) continue;
        upsert.run({
          symbol,
          price: quote.price,
          previousClose: quote.previousClose,
          currency: quote.currency,
          marketState: quote.marketState,
          provider: quote.provider,
          delayed: quote.delayed ? 1 : 0,
          asOf: quote.asOf === null ? null : Date.parse(quote.asOf),
          now,
        });
      }
    })();
    this.dirty.clear();
  }

  /** Forgets saved prices of symbols nothing uses any more. */
  cleanup(): void {
    const tracked = new Set(this.trackedSymbols());
    for (const symbol of [...this.quotes.keys()]) {
      if (!tracked.has(symbol)) {
        this.quotes.delete(symbol);
        this.sqlite.prepare('DELETE FROM quote_snapshots WHERE symbol = ?').run(symbol);
      }
    }
  }

  // --- Lookups ------------------------------------------------------------------------------

  /** Validates a symbol with a provider and returns its details (throws 404 if unknown). */
  async describe(symbol: string): Promise<{ name: string; exchange: string; currency: string }> {
    const commodity = commodityFor(symbol);
    // Spot prices arrive from the stream within seconds; the future would be another price.
    if (commodity && this.isSpot(symbol)) {
      return { name: commodity.name, exchange: 'Spot', currency: 'USD' };
    }
    let quotes: ProviderQuote[];
    try {
      quotes = await this.deps.yahoo.quotes([symbol]);
    } catch (error) {
      this.deps.log.warn({ err: error, symbol }, 'yahoo describe failed');
      throw new AppError(
        503,
        'SERVICE_UNAVAILABLE',
        'Il servizio delle quotazioni non risponde: riprova tra poco.',
      );
    }
    const quote = quotes.find((item) => item.symbol === symbol);
    if (typeof quote?.price !== 'number')
      throw new AppError(404, 'NOT_FOUND', `Simbolo «${symbol}» non trovato.`);
    // Prime the price right away (the next refresh does it for good).
    if (this.providerFor(symbol) === 'yahoo') this.apply('yahoo', quote, true);
    return {
      name: commodityFor(symbol)?.name ?? quote.name ?? symbol,
      exchange: quote.exchange ?? exchangeLabelFor(symbol),
      currency: quote.currency ?? 'USD',
    };
  }

  async search(query: string): Promise<SearchResult[]> {
    // "oro", "petrolio": Yahoo knows commodities only by their English future names.
    const commodities: SearchResult[] = searchCommodities(query).map((item) => ({
      symbol: item.symbol,
      name: item.name,
      exchange: item.unit,
      type: 'Materia prima',
    }));
    const withCommodities = (results: SearchResult[]) => [
      ...commodities,
      ...results.filter((result) => !commodities.some((item) => item.symbol === result.symbol)),
    ];
    try {
      return withCommodities(await this.deps.yahoo.search(query));
    } catch (error) {
      if (!this.deps.finnhub) {
        if (commodities.length > 0) return commodities;
        throw unavailable(error, this.deps.log);
      }
      try {
        return withCommodities(await this.deps.finnhub.search(query));
      } catch (inner) {
        if (commodities.length > 0) return commodities;
        throw unavailable(inner, this.deps.log);
      }
    }
  }

  async history(symbol: string, range: HistoryRange): Promise<History> {
    const key = `${symbol}|${range}`;
    const cached = this.historyCache.get(key);
    if (cached && this.deps.now() - cached.at < HISTORY_TTL_MS) return cached.history;
    try {
      const result = await this.deps.yahoo.history(symbol, range);
      const history: History = { symbol, range, currency: result.currency, points: result.points };
      this.historyCache.set(key, { at: this.deps.now(), history });
      return history;
    } catch (error) {
      if (cached) return cached.history;
      throw unavailable(error, this.deps.log);
    }
  }

  /**
   * Candlestick patterns on the last closed sessions of a symbol (daily candles from Yahoo,
   * cached; the last answer is kept if Yahoo fails).
   */
  async patterns(symbol: string): Promise<SymbolPatterns> {
    const cached = this.patternsCache.get(symbol);
    if (cached && this.deps.now() - cached.at < PATTERNS_TTL_MS) return cached.patterns;
    try {
      const result = await this.deps.yahoo.dailyCandles(symbol);
      const candles = result.candles.slice(-PATTERN_CANDLES).reverse();
      const patterns: SymbolPatterns = {
        symbol,
        name: await this.companyName(symbol),
        currency: result.currency,
        candles: candles.length < PATTERN_CANDLES ? [] : candles,
        signals: scanCandlePatterns(candles),
      };
      this.patternsCache.set(symbol, { at: this.deps.now(), patterns });
      return patterns;
    } catch (error) {
      if (cached) return cached.patterns;
      throw unavailable(error, this.deps.log);
    }
  }

  /** The scanner on every symbol of the list, a few at a time; failures are listed apart. */
  async scanWatchlist(): Promise<PatternScan> {
    const symbols = this.watchlist().map((item) => item.symbol);
    const results = new Map<string, SymbolPatterns | null>();
    let next = 0;
    const worker = async () => {
      while (next < symbols.length) {
        const symbol = symbols[next];
        next += 1;
        if (symbol === undefined) break;
        try {
          results.set(symbol, await this.patterns(symbol));
        } catch {
          results.set(symbol, null);
        }
      }
    };
    await Promise.all(Array.from({ length: SCAN_CONCURRENCY }, worker));
    const items: SymbolPatterns[] = [];
    const failed: string[] = [];
    for (const symbol of symbols) {
      const patterns = results.get(symbol);
      if (patterns) items.push(patterns);
      else failed.push(symbol);
    }
    return { items, failed };
  }

  /** Latest headlines about a symbol (cached; the last ones are kept if Yahoo fails). */
  async news(symbol: string): Promise<NewsItem[]> {
    const cached = this.newsCache.get(symbol);
    if (cached && this.deps.now() - cached.at < NEWS_TTL_MS) return cached.news;
    try {
      const news = await this.deps.news.news(symbol, () => this.companyName(symbol));
      this.newsCache.set(symbol, { at: this.deps.now(), news });
      return news;
    } catch (error) {
      if (cached) return cached.news;
      this.deps.log.warn({ err: error, symbol }, 'market news failed');
      throw new AppError(
        503,
        'SERVICE_UNAVAILABLE',
        'Il servizio delle notizie non risponde: riprova tra poco.',
      );
    }
  }

  private async companyName(symbol: string): Promise<string | null> {
    const row = this.sqlite.prepare('SELECT name FROM watchlist WHERE symbol = ?').get(symbol) as
      Pick<WatchlistRow, 'name'> | undefined;
    if (row) return row.name;
    try {
      return (await this.describe(symbol)).name;
    } catch {
      return null;
    }
  }

  /** Today's intraday closes for the list's small charts (cached; failures are skipped). */
  async sparklines(symbols: string[]): Promise<Record<string, number[]>> {
    const result: Record<string, number[]> = {};
    for (const symbol of symbols) {
      const cached = this.sparkCache.get(symbol);
      if (cached && this.deps.now() - cached.at < SPARKLINE_TTL_MS) {
        result[symbol] = cached.points;
        continue;
      }
      try {
        const history = await this.deps.yahoo.history(symbol, '1d');
        // At most ~80 points: enough for a 100-pixel chart.
        const step = Math.max(1, Math.ceil(history.points.length / 80));
        const points = history.points
          .filter((_, index) => index % step === 0)
          .map((point) => point.close);
        this.sparkCache.set(symbol, { at: this.deps.now(), points });
        result[symbol] = points;
      } catch {
        if (cached) result[symbol] = cached.points;
      }
    }
    return result;
  }

  status(): MarketStatus {
    const now = this.deps.now();
    return {
      exchanges: EXCHANGE_IDS.map((id) => ({
        exchange: id,
        label: exchangeLabel(id),
        ...exchangeStatus(id, now),
      })),
      realtime: this.realtime,
    };
  }

  // --- Watchlist ----------------------------------------------------------------------------

  watchlist(): WatchlistItem[] {
    const rows = this.sqlite
      .prepare('SELECT * FROM watchlist ORDER BY sort_order, id')
      .all() as WatchlistRow[];
    return rows.map((row) => ({
      symbol: row.symbol,
      name: row.name,
      exchange: row.exchange,
      currency: row.currency,
      sortOrder: row.sort_order,
      quote: this.quote(row.symbol),
    }));
  }

  async addToWatchlist(symbol: string): Promise<WatchlistItem[]> {
    const exists = this.sqlite.prepare('SELECT 1 FROM watchlist WHERE symbol = ?').get(symbol);
    if (exists) throw new AppError(409, 'CONFLICT', `${symbol} è già nella lista.`);
    const details = await this.describe(symbol);
    const next = this.sqlite
      .prepare('SELECT coalesce(max(sort_order) + 1, 0) AS n FROM watchlist')
      .get() as { n: number };
    this.sqlite
      .prepare(
        'INSERT INTO watchlist (symbol, name, exchange, currency, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(symbol, details.name, details.exchange, details.currency, next.n, this.deps.now());
    this.syncStream();
    this.persist();
    return this.watchlist();
  }

  removeFromWatchlist(symbol: string): WatchlistItem[] {
    const result = this.sqlite.prepare('DELETE FROM watchlist WHERE symbol = ?').run(symbol);
    if (result.changes === 0) throw new AppError(404, 'NOT_FOUND', `${symbol} non è nella lista.`);
    this.syncStream();
    return this.watchlist();
  }

  reorderWatchlist(symbols: string[]): WatchlistItem[] {
    const existing = this.watchlist().map((item) => item.symbol);
    const same =
      symbols.length === existing.length &&
      new Set(symbols).size === symbols.length &&
      symbols.every((symbol) => existing.includes(symbol));
    if (!same)
      throw new AppError(400, 'BAD_REQUEST', 'L’ordine deve contenere tutti i titoli della lista.');
    const update = this.sqlite.prepare('UPDATE watchlist SET sort_order = ? WHERE symbol = ?');
    this.sqlite.transaction(() => {
      symbols.forEach((symbol, index) => update.run(index, symbol));
    })();
    return this.watchlist();
  }

  stop(): void {
    this.deps.stream?.stop();
    if (this.viewerTimer) clearInterval(this.viewerTimer);
    this.viewerTimer = null;
    if (this.emitTimer) clearTimeout(this.emitTimer);
  }
}

function exchangeLabelFor(symbol: string): string {
  const exchange = exchangeFor(symbol);
  return exchange ? exchangeLabel(exchange) : '';
}

function unavailable(error: unknown, log: FastifyBaseLogger): AppError {
  log.warn({ err: error }, 'market data provider failed');
  return new AppError(
    503,
    'SERVICE_UNAVAILABLE',
    'Il servizio delle quotazioni non risponde: riprova tra poco.',
  );
}
