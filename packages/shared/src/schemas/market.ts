import { z } from 'zod';

/**
 * Tickers as Yahoo writes them: "AAPL", "ENI.MI", "VWCE.DE", "^GSPC", "EURUSD=X", "BRK-B".
 * Always upper case.
 */
export const SYMBOL_PATTERN = /^[A-Z0-9^][A-Z0-9.\-^=]{0,19}$/;

export const symbolSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .refine((value) => SYMBOL_PATTERN.test(value), { error: 'Simbolo non valido.' });

/** A decimal number as text ("12.5", "-3", "0.0001"): money never goes through floats. */
export const DECIMAL_PATTERN = /^-?\d{1,15}(\.\d{1,10})?$/;
const decimalString = (message: string) =>
  z
    .string()
    .trim()
    .transform((value) => value.replace(',', '.'))
    .refine((value) => DECIMAL_PATTERN.test(value), { error: message });

export const MARKET_STATES = ['pre', 'open', 'post', 'closed'] as const;
export type MarketState = (typeof MARKET_STATES)[number];

export const PROVIDERS = ['finnhub', 'yahoo'] as const;
export type ProviderName = (typeof PROVIDERS)[number];

export const quoteSchema = z.object({
  symbol: z.string(),
  price: z.number().nullable(),
  previousClose: z.number().nullable(),
  change: z.number().nullable(),
  changePercent: z.number().nullable(),
  currency: z.string().nullable(),
  marketState: z.enum(MARKET_STATES),
  provider: z.enum(PROVIDERS),
  /** Delayed data (Yahoo, about 15 minutes for European exchanges). */
  delayed: z.boolean(),
  /** Time of the last price (UTC ISO). */
  asOf: z.iso.datetime().nullable(),
  /** The provider is not answering: this is the last known price. */
  stale: z.boolean(),
});
export type Quote = z.infer<typeof quoteSchema>;

export const searchResultSchema = z.object({
  symbol: z.string(),
  name: z.string(),
  exchange: z.string(),
  type: z.string(),
});
export type SearchResult = z.infer<typeof searchResultSchema>;
export const searchResultsSchema = z.object({ results: z.array(searchResultSchema) });

export const watchlistItemSchema = z.object({
  symbol: z.string(),
  name: z.string(),
  exchange: z.string(),
  currency: z.string(),
  sortOrder: z.number().int(),
  quote: quoteSchema.nullable(),
});
export type WatchlistItem = z.infer<typeof watchlistItemSchema>;
export const watchlistSchema = z.object({ items: z.array(watchlistItemSchema) });

export const watchlistAddSchema = z.object({ symbol: symbolSchema });
export const watchlistOrderSchema = z.object({ symbols: z.array(z.string()).min(1) });

/** Intraday prices for the small charts of the list (one point every few minutes). */
export const sparklinesSchema = z.object({
  sparklines: z.record(z.string(), z.array(z.number())),
});

export const HISTORY_RANGES = ['1d', '5d', '1mo', '1y', '5y'] as const;
export type HistoryRange = (typeof HISTORY_RANGES)[number];
export const HISTORY_RANGE_LABELS: Record<HistoryRange, string> = {
  '1d': '1G',
  '5d': '1S',
  '1mo': '1M',
  '1y': '1A',
  '5y': '5A',
};

export const historySchema = z.object({
  symbol: z.string(),
  range: z.enum(HISTORY_RANGES),
  currency: z.string().nullable(),
  /** UTC seconds and closing prices; open, high and low when the source gives them (candles). */
  points: z.array(
    z.object({
      time: z.number().int(),
      close: z.number(),
      open: z.number().optional(),
      high: z.number().optional(),
      low: z.number().optional(),
    }),
  ),
});
export type History = z.infer<typeof historySchema>;

/** One headline about a symbol; the article stays on the publisher's site. */
export const newsItemSchema = z.object({
  title: z.string(),
  url: z.url({ protocol: /^https?$/ }),
  source: z.string(),
  /** Short plain text, '' when the source gives none. */
  summary: z.string(),
  publishedAt: z.iso.datetime(),
  language: z.enum(['it', 'en']),
});
export type NewsItem = z.infer<typeof newsItemSchema>;
export const newsListSchema = z.object({ news: z.array(newsItemSchema) });

/** A candlestick pattern found on the last closed session, with the level to watch. */
export const patternSignalSchema = z.object({
  id: z.string(),
  name: z.string(),
  action: z.enum(['BUY', 'SELL']),
  level: z.number(),
});
export type PatternSignalItem = z.infer<typeof patternSignalSchema>;

export const sessionCandleSchema = z.object({
  /** Exchange calendar day. */
  date: z.iso.date(),
  open: z.number(),
  high: z.number(),
  low: z.number(),
  close: z.number(),
});
export type SessionCandle = z.infer<typeof sessionCandleSchema>;

export const symbolPatternsSchema = z.object({
  symbol: z.string(),
  name: z.string().nullable(),
  currency: z.string().nullable(),
  /** The sessions read by the scanner, most recent first (empty without enough data). */
  candles: z.array(sessionCandleSchema),
  signals: z.array(patternSignalSchema),
});
export type SymbolPatterns = z.infer<typeof symbolPatternsSchema>;

/** The scanner run on the whole list; `failed` are the symbols Yahoo did not answer for. */
export const patternScanSchema = z.object({
  items: z.array(symbolPatternsSchema),
  failed: z.array(z.string()),
});
export type PatternScan = z.infer<typeof patternScanSchema>;

/** Market status of an exchange, from the provider or the local calendar. */
export const exchangeStatusSchema = z.object({
  exchange: z.string(),
  label: z.string(),
  state: z.enum(MARKET_STATES),
  /** "Apre alle 15:30" / "Chiude alle 17:30" in Italian time, or a holiday name. */
  detail: z.string(),
});
export const marketStatusSchema = z.object({
  exchanges: z.array(exchangeStatusSchema),
  realtime: z.boolean(),
});
export type MarketStatus = z.infer<typeof marketStatusSchema>;

// --- Portfolio ------------------------------------------------------------------------------

export const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'JPY', 'CAD', 'SEK', 'DKK', 'NOK'] as const;

export const positionInputSchema = z.object({
  symbol: symbolSchema,
  quantity: decimalString('Quantità non valida.').refine(
    (value) => !value.startsWith('-') && Number(value) > 0,
    {
      error: 'La quantità deve essere maggiore di zero.',
    },
  ),
  /** Average purchase price per share, in `currency`. */
  avgPrice: decimalString('Prezzo non valido.').refine((value) => !value.startsWith('-'), {
    error: 'Il prezzo non può essere negativo.',
  }),
  currency: z.enum(CURRENCIES),
  note: z.string().trim().max(500),
});
export type PositionInput = z.input<typeof positionInputSchema>;

/** Values are decimal strings; null when the price is unknown. */
export const positionSchema = z.object({
  id: z.number().int(),
  symbol: z.string(),
  name: z.string(),
  quantity: z.string(),
  avgPrice: z.string(),
  currency: z.string(),
  note: z.string(),
  price: z.string().nullable(),
  marketValue: z.string().nullable(),
  marketValueEur: z.string().nullable(),
  costEur: z.string().nullable(),
  dayChangeEur: z.string().nullable(),
  totalPlEur: z.string().nullable(),
  totalPlPercent: z.string().nullable(),
  quote: quoteSchema.nullable(),
});
export type Position = z.infer<typeof positionSchema>;

export const portfolioSchema = z.object({
  positions: z.array(positionSchema),
  totals: z.object({
    marketValueEur: z.string(),
    costEur: z.string(),
    dayChangeEur: z.string(),
    totalPlEur: z.string(),
    totalPlPercent: z.string().nullable(),
    /** Positions left out of the totals because their price or exchange rate is unknown. */
    missing: z.number().int(),
  }),
  /** EUR → currency rates used (ECB reference rates), and their date. */
  fx: z.object({ date: z.string().nullable(), rates: z.record(z.string(), z.number()) }),
});
export type Portfolio = z.infer<typeof portfolioSchema>;

// --- Alerts ---------------------------------------------------------------------------------

export const ALERT_KINDS = ['above', 'below', 'change'] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export const alertInputSchema = z.object({
  symbol: symbolSchema,
  kind: z.enum(ALERT_KINDS),
  /** Price for above/below; percent (absolute daily change) for "change". */
  threshold: decimalString('Soglia non valida.').refine(
    (value) => !value.startsWith('-') && Number(value) > 0,
    {
      error: 'La soglia deve essere maggiore di zero.',
    },
  ),
  /** Fires again once the condition has stopped and become true again. */
  rearm: z.boolean(),
});
export type AlertInput = z.input<typeof alertInputSchema>;

export const alertSchema = z.object({
  id: z.number().int(),
  symbol: z.string(),
  kind: z.enum(ALERT_KINDS),
  threshold: z.string(),
  rearm: z.boolean(),
  active: z.boolean(),
  lastTriggeredAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type PriceAlert = z.infer<typeof alertSchema>;
export const alertListSchema = z.object({ alerts: z.array(alertSchema) });

/** Events on the multiplexed /api/stream (Server-Sent Events). */
export const streamQuoteEventSchema = z.object({ quotes: z.array(quoteSchema) });

// --- Commodities ----------------------------------------------------------------------------

export interface Commodity {
  /** QG symbol: the Yahoo front-month future ("GC=F"), used for charts and without Finnhub. */
  symbol: string;
  /** Finnhub real-time spot price (OANDA), used when a Finnhub key is configured. */
  spot: string;
  /** Italian name shown instead of Yahoo's "Gold Feb 27". */
  name: string;
  /** What one price refers to: "USD per oncia". */
  unit: string;
  /** Words that find it in the search, Italian and English, lower case. */
  aliases: string[];
}

/** Main commodities, as futures (the price traders quote for gold, oil…). */
export const COMMODITIES: readonly Commodity[] = [
  {
    symbol: 'GC=F',
    spot: 'OANDA:XAU_USD',
    name: 'Oro',
    unit: 'USD per oncia',
    aliases: ['oro', 'gold'],
  },
  {
    symbol: 'SI=F',
    spot: 'OANDA:XAG_USD',
    name: 'Argento',
    unit: 'USD per oncia',
    aliases: ['argento', 'silver'],
  },
  {
    symbol: 'PL=F',
    spot: 'OANDA:XPT_USD',
    name: 'Platino',
    unit: 'USD per oncia',
    aliases: ['platino', 'platinum'],
  },
  {
    symbol: 'PA=F',
    spot: 'OANDA:XPD_USD',
    name: 'Palladio',
    unit: 'USD per oncia',
    aliases: ['palladio', 'palladium'],
  },
  {
    symbol: 'HG=F',
    spot: 'OANDA:XCU_USD',
    name: 'Rame',
    unit: 'USD per libbra',
    aliases: ['rame', 'copper'],
  },
  {
    symbol: 'CL=F',
    spot: 'OANDA:WTICO_USD',
    name: 'Petrolio WTI',
    unit: 'USD per barile',
    aliases: ['petrolio', 'greggio', 'wti', 'crude', 'oil'],
  },
  {
    symbol: 'BZ=F',
    spot: 'OANDA:BCO_USD',
    name: 'Petrolio Brent',
    unit: 'USD per barile',
    aliases: ['petrolio', 'greggio', 'brent', 'crude', 'oil'],
  },
  {
    symbol: 'NG=F',
    spot: 'OANDA:NATGAS_USD',
    name: 'Gas naturale',
    unit: 'USD per MMBtu',
    aliases: ['gas', 'metano', 'natural gas'],
  },
];

export function commodityFor(symbol: string): Commodity | undefined {
  return COMMODITIES.find((item) => item.symbol === symbol.toUpperCase());
}

/** Commodities whose name or alias starts with the query ("pet" → WTI and Brent). */
export function searchCommodities(query: string): Commodity[] {
  const words = query.trim().toLocaleLowerCase('it-IT');
  if (words.length < 2) return [];
  return COMMODITIES.filter(
    (item) =>
      item.symbol.toLowerCase() === words ||
      [item.name.toLocaleLowerCase('it-IT'), ...item.aliases].some((alias) =>
        alias.startsWith(words),
      ),
  );
}
