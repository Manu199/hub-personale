import type { FastifyBaseLogger } from 'fastify';
import YahooFinance from 'yahoo-finance2';
import type { HistoryRange, MarketState, SearchResult } from '@qg/shared';
import type { MarketDataProvider, ProviderHistory, ProviderQuote } from './provider';

const DAY = 24 * 60 * 60 * 1000;

/** Chart window and resolution for each range of the detail page. */
const RANGES: Record<HistoryRange, { span: number; interval: '5m' | '15m' | '1d' | '1wk' }> = {
  // A few days back, then trimmed to the last session (weekends and holidays have no data).
  '1d': { span: 5 * DAY, interval: '5m' },
  '5d': { span: 8 * DAY, interval: '15m' },
  '1mo': { span: 31 * DAY, interval: '1d' },
  '1y': { span: 366 * DAY, interval: '1d' },
  '5y': { span: 5 * 366 * DAY, interval: '1wk' },
};

/** A string field of Yahoo's loosely typed answers, or ''. */
function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function mapState(state: string | undefined): MarketState | null {
  switch (state) {
    case 'REGULAR':
      return 'open';
    case 'PRE':
    case 'PREPRE':
      return 'pre';
    case 'POST':
    case 'POSTPOST':
      return 'post';
    case 'CLOSED':
      return 'closed';
    default:
      return null;
  }
}

/**
 * Yahoo Finance through the unofficial yahoo-finance2 library: every exchange (Milan, Xetra…),
 * history and search, with prices delayed by about 15 minutes. It can break without notice:
 * callers handle errors and keep the last known price.
 */
export class YahooProvider implements MarketDataProvider {
  readonly name = 'yahoo' as const;
  readonly delayed = true;
  private readonly client: InstanceType<typeof YahooFinance>;

  constructor(log: FastifyBaseLogger, fetchImpl?: typeof fetch) {
    this.client = new YahooFinance({
      suppressNotices: ['yahooSurvey', 'ripHistorical'],
      versionCheck: false,
      validation: { logErrors: false, logOptionsErrors: false },
      logger: {
        info: (...args: unknown[]) => log.debug({ yahoo: args }, 'yahoo-finance2'),
        warn: (...args: unknown[]) => log.warn({ yahoo: args }, 'yahoo-finance2'),
        error: (...args: unknown[]) => log.error({ yahoo: args }, 'yahoo-finance2'),
        debug: (...args: unknown[]) => log.debug({ yahoo: args }, 'yahoo-finance2'),
        dir: (...args: unknown[]) => log.debug({ yahoo: args }, 'yahoo-finance2'),
      },
      ...(fetchImpl ? { fetch: fetchImpl } : {}),
    });
  }

  async search(query: string): Promise<SearchResult[]> {
    const result = await this.client.search(
      query,
      { quotesCount: 12, newsCount: 0 },
      { validateResult: false },
    );
    const quotes = (result as { quotes?: Record<string, unknown>[] }).quotes ?? [];
    return quotes
      .filter((quote) => typeof quote.symbol === 'string' && quote.isYahooFinance !== false)
      .map((quote) => ({
        symbol: String(quote.symbol).toUpperCase(),
        name: text(quote.longname) || text(quote.shortname) || String(quote.symbol),
        exchange: text(quote.exchDisp) || text(quote.exchange),
        type: text(quote.typeDisp) || text(quote.quoteType),
      }));
  }

  async quotes(symbols: string[]): Promise<ProviderQuote[]> {
    if (symbols.length === 0) return [];
    const result = (await this.client.quote(symbols, {}, { validateResult: false })) as unknown;
    const list = (Array.isArray(result) ? result : [result]) as Record<string, unknown>[];
    return list
      .filter((quote) => typeof quote.symbol === 'string')
      .map((quote) => {
        const time = quote.regularMarketTime;
        const price =
          typeof quote.regularMarketPrice === 'number' ? quote.regularMarketPrice : null;
        return {
          symbol: String(quote.symbol).toUpperCase(),
          price,
          previousClose:
            typeof quote.regularMarketPreviousClose === 'number'
              ? quote.regularMarketPreviousClose
              : null,
          currency: typeof quote.currency === 'string' ? quote.currency.toUpperCase() : null,
          marketState: mapState(
            typeof quote.marketState === 'string' ? quote.marketState : undefined,
          ),
          time:
            time instanceof Date ? time.getTime() : typeof time === 'number' ? time * 1000 : null,
          name: String(quote.longName ?? quote.shortName ?? quote.symbol),
          exchange: typeof quote.fullExchangeName === 'string' ? quote.fullExchangeName : null,
        };
      });
  }

  async history(symbol: string, range: HistoryRange): Promise<ProviderHistory> {
    const { span, interval } = RANGES[range];
    const result = (await this.client.chart(
      symbol,
      { period1: new Date(Date.now() - span), interval, return: 'array' },
      { validateResult: false },
    )) as {
      meta?: { currency?: string };
      quotes?: { date?: Date | string; close?: number | null }[];
    };
    let points = (result.quotes ?? []).flatMap((quote) =>
      typeof quote.close === 'number' && quote.date !== undefined
        ? [{ time: Math.floor(new Date(quote.date).getTime() / 1000), close: quote.close }]
        : [],
    );
    if (range === '1d' && points.length > 0) {
      // Keep only the last session: points within 16 hours of the last one.
      const last = points[points.length - 1]?.time ?? 0;
      points = points.filter((point) => point.time > last - 16 * 3600);
    }
    return { currency: result.meta?.currency?.toUpperCase() ?? null, points };
  }
}
