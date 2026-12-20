/**
 * Candlestick pattern scanner on daily candles. Index 0 is the last closed session ("ieri" for
 * the next session), 1 the one before, and so on: `O1` in the owner's notation is `c[1].open`.
 * Each pattern gives an action and the entry level to watch in the next session.
 *
 * New patterns go at the end of `CANDLE_PATTERNS`; the scanner needs no other change.
 */

export interface Candle {
  open: number;
  high: number;
  low: number;
  close: number;
}

export type PatternAction = 'BUY' | 'SELL';

export interface CandlePattern {
  id: string;
  name: string;
  action: PatternAction;
  test: (c: readonly Candle[]) => boolean;
  /** The entry level shown with the signal. */
  level: (c: readonly Candle[]) => number;
}

export interface PatternSignal {
  id: string;
  name: string;
  action: PatternAction;
  level: number;
}

/** How many closed sessions the patterns read (O…O3). */
export const PATTERN_CANDLES = 4;

/** Prices from a data feed are floats: "open equals low" means equal to the cent fraction. */
function same(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}

const at = (c: readonly Candle[], index: number): Candle => {
  const candle = c[index];
  if (!candle) throw new Error(`Missing candle ${String(index)}`);
  return candle;
};

const O = (c: readonly Candle[], i = 0) => at(c, i).open;
const H = (c: readonly Candle[], i = 0) => at(c, i).high;
const L = (c: readonly Candle[], i = 0) => at(c, i).low;
const C = (c: readonly Candle[], i = 0) => at(c, i).close;

const up = (c: readonly Candle[], i = 0) => C(c, i) > O(c, i);
const down = (c: readonly Candle[], i = 0) => C(c, i) < O(c, i);

const boomer = (c: readonly Candle[]) =>
  H(c) < H(c, 1) && H(c, 1) < H(c, 2) && L(c) > L(c, 1) && L(c, 1) > L(c, 2);

const twentyOneC = (c: readonly Candle[]) =>
  H(c) > H(c, 1) && H(c) > H(c, 2) && L(c) < L(c, 1) && L(c) < L(c, 2);

export const CANDLE_PATTERNS: readonly CandlePattern[] = [
  {
    id: '3dr-rialzista',
    name: 'Setup rialzista 3DR',
    action: 'BUY',
    test: (c) => up(c) && down(c, 1) && down(c, 2) && down(c, 3),
    level: (c) => H(c),
  },
  {
    id: '3dr-ribassista',
    name: 'Setup ribassista 3DR',
    action: 'SELL',
    test: (c) => down(c) && up(c, 1) && up(c, 2) && up(c, 3),
    level: (c) => L(c),
  },
  {
    id: 'bottom',
    name: 'Setup rialzista del pattern Bottom',
    action: 'BUY',
    test: (c) => same(O(c), L(c)) && H(c) > C(c) && up(c, 1) && L(c) > L(c, 1),
    level: (c) => H(c),
  },
  {
    // The pasted version asked for H < C, which can never happen: this is the mirror of Bottom.
    id: 'top',
    name: 'Setup ribassista del pattern Top',
    action: 'SELL',
    test: (c) => same(O(c), H(c)) && L(c) < C(c) && down(c, 1) && H(c) < H(c, 1),
    level: (c) => L(c),
  },
  {
    id: 'bw-r',
    name: 'Setup rialzista del pattern BW-R',
    action: 'BUY',
    test: (c) =>
      up(c) && down(c, 1) && O(c) > C(c, 1) && H(c) < H(c, 1) && L(c) > L(c, 1) && C(c) > O(c, 1),
    level: (c) => H(c, 1),
  },
  {
    id: 'wb-r',
    name: 'Setup ribassista del pattern WB-R',
    action: 'SELL',
    test: (c) =>
      down(c) && up(c, 1) && O(c) < C(c, 1) && H(c) < H(c, 1) && L(c) > L(c, 1) && C(c) < O(c, 1),
    level: (c) => L(c, 1),
  },
  {
    id: 'engulfing-rialzista',
    name: 'Engulfing rialzista',
    action: 'BUY',
    test: (c) => down(c, 1) && O(c) < C(c, 1) && C(c) > O(c, 1),
    level: (c) => H(c),
  },
  {
    id: 'engulfing-ribassista',
    name: 'Engulfing ribassista',
    action: 'SELL',
    test: (c) => up(c, 1) && O(c) > C(c, 1) && C(c) < O(c, 1),
    level: (c) => L(c),
  },
  {
    id: 'harami-rialzista',
    name: 'Harami rialzista',
    action: 'BUY',
    test: (c) => up(c) && down(c, 1) && H(c) < O(c, 1) && L(c) > C(c, 1),
    level: (c) => H(c),
  },
  {
    id: 'harami-ribassista',
    name: 'Harami ribassista',
    action: 'SELL',
    test: (c) => down(c) && up(c, 1) && L(c) > O(c, 1) && H(c) < C(c, 1),
    level: (c) => L(c, 1),
  },
  {
    id: 'key-reversal-rialzista',
    name: 'Key reversal rialzista',
    action: 'BUY',
    test: (c) => O(c) < C(c, 1) && L(c) < L(c, 1) && C(c) > H(c, 1),
    level: (c) => H(c),
  },
  {
    id: 'key-reversal-ribassista',
    name: 'Key reversal ribassista',
    action: 'SELL',
    test: (c) => O(c) > C(c, 1) && H(c) > H(c, 1) && C(c) < L(c, 1),
    level: (c) => L(c),
  },
  {
    id: 'opening-reversal-rialzista',
    name: 'Opening reversal rialzista',
    action: 'BUY',
    test: (c) => up(c) && H(c) < L(c, 1),
    level: (c) => H(c),
  },
  {
    id: 'opening-reversal-ribassista',
    name: 'Opening reversal ribassista',
    action: 'SELL',
    test: (c) => down(c) && L(c) > H(c, 1),
    level: (c) => L(c),
  },
  {
    id: 'piercing-line',
    name: 'Piercing line rialzista',
    action: 'BUY',
    test: (c) =>
      O(c) < L(c, 1) && H(c) < H(c, 1) && down(c, 1) && C(c) > (O(c, 1) - C(c, 1)) * 0.5 + C(c, 1),
    level: (c) => H(c),
  },
  {
    // Middle of yesterday's body: the pasted version added half the body to C1 instead of O1.
    id: 'dark-cloud-cover',
    name: 'Dark cloud cover ribassista',
    action: 'SELL',
    test: (c) =>
      O(c) > L(c, 1) && H(c) > H(c, 1) && up(c, 1) && C(c) < (C(c, 1) - O(c, 1)) * 0.5 + O(c, 1),
    level: (c) => L(c),
  },
  {
    id: '21c-rialzista',
    name: '21-C rialzista',
    action: 'BUY',
    test: (c) => up(c) && twentyOneC(c) && C(c, 1) < C(c, 2),
    level: (c) => H(c),
  },
  {
    // The pasted version started with C > O like the bullish one.
    id: '21c-ribassista',
    name: '21-C ribassista',
    action: 'SELL',
    test: (c) => down(c) && twentyOneC(c) && C(c, 1) > C(c, 2),
    level: (c) => L(c),
  },
  {
    // Boomer gives both sides: buy above the high, sell below the low.
    id: 'boomer-rialzista',
    name: 'Boomer (rottura al rialzo)',
    action: 'BUY',
    test: boomer,
    level: (c) => H(c),
  },
  {
    id: 'boomer-ribassista',
    name: 'Boomer (rottura al ribasso)',
    action: 'SELL',
    test: boomer,
    level: (c) => L(c),
  },
  {
    id: 'hikkake-rialzista',
    name: 'Hikkake rialzista',
    action: 'BUY',
    test: (c) => H(c) < H(c, 1) && H(c, 1) < H(c, 2) && L(c) < L(c, 1) && L(c, 1) > L(c, 2),
    level: (c) => H(c, 1),
  },
  {
    id: 'hikkake-ribassista',
    name: 'Hikkake ribassista',
    action: 'SELL',
    test: (c) => H(c) > H(c, 1) && H(c, 1) < H(c, 2) && L(c) > L(c, 1) && L(c, 1) > L(c, 2),
    level: (c) => L(c, 1),
  },
  {
    id: 'long-tail-rialzista',
    name: 'Long tail reversal rialzista',
    action: 'BUY',
    test: (c) =>
      up(c) &&
      L(c) < L(c, 1) &&
      O(c) - L(c) > (H(c) - C(c)) * 2 &&
      O(c) - L(c) > (C(c) - O(c)) * 2 &&
      L(c, 1) < L(c, 2),
    level: (c) => H(c),
  },
  {
    id: 'long-tail-ribassista',
    name: 'Long tail reversal ribassista',
    action: 'SELL',
    test: (c) =>
      down(c) &&
      H(c) > H(c, 1) &&
      H(c) - O(c) > (C(c) - L(c)) * 2 &&
      H(c) - O(c) > (O(c) - C(c)) * 2 &&
      H(c, 1) > H(c, 2),
    level: (c) => L(c),
  },
];

/**
 * The patterns found on the given sessions, most recent first. Fewer than `PATTERN_CANDLES`
 * sessions: nothing can be said, so no signal.
 */
export function scanCandlePatterns(
  candles: readonly Candle[],
  patterns: readonly CandlePattern[] = CANDLE_PATTERNS,
): PatternSignal[] {
  if (candles.length < PATTERN_CANDLES) return [];
  return patterns
    .filter((pattern) => pattern.test(candles))
    .map((pattern) => ({
      id: pattern.id,
      name: pattern.name,
      action: pattern.action,
      level: pattern.level(candles),
    }));
}
