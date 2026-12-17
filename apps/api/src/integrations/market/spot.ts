import { commodityFor, type MarketState } from '@qg/shared';

/**
 * Symbols QG follows in real time through the Finnhub WebSocket besides US stocks: commodities
 * as OANDA spot prices and Yahoo crypto pairs ("BTC-USD") as Binance trades in USDT.
 */
export type LiveKind = 'spot' | 'crypto';

const CRYPTO = /^([A-Z0-9]{2,10})-USD$/;

export function liveKindFor(symbol: string): LiveKind | null {
  if (commodityFor(symbol)) return 'spot';
  if (CRYPTO.test(symbol)) return 'crypto';
  return null;
}

/** The Finnhub stream symbol for a commodity or a crypto pair (null for anything else). */
export function liveSymbolFor(symbol: string): string | null {
  const commodity = commodityFor(symbol);
  if (commodity) return commodity.spot;
  const crypto = CRYPTO.exec(symbol);
  return crypto ? `BINANCE:${crypto[1] ?? ''}USDT` : null;
}

const NEW_YORK = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'short',
  hour: '2-digit',
  hourCycle: 'h23',
});

function newYork(time: number): { date: string; weekday: string; hour: number } {
  const parts = Object.fromEntries(
    NEW_YORK.formatToParts(new Date(time)).map((part) => [part.type, part.value]),
  );
  return {
    date: `${parts.year ?? ''}-${parts.month ?? ''}-${parts.day ?? ''}`,
    weekday: parts.weekday ?? '',
    hour: Number(parts.hour),
  };
}

/**
 * The trading day of a spot price: it starts at 17:00 New York (the rollover of the OTC
 * market), so a price of Sunday evening already belongs to Monday.
 */
export function spotSession(time: number): string {
  return newYork(time + 7 * 3_600_000).date;
}

/** OTC spot market: Sunday 18:00 to Friday 17:00 New York, with a break 17:00–18:00. */
export function spotState(now: number): MarketState {
  const { weekday, hour } = newYork(now);
  const closed =
    weekday === 'Sat' ||
    (weekday === 'Fri' && hour >= 17) ||
    (weekday === 'Sun' && hour < 18) ||
    hour === 17;
  return closed ? 'closed' : 'open';
}
