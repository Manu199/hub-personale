import { describe, expect, it } from 'vitest';
import { CANDLE_PATTERNS, scanCandlePatterns, type Candle } from './patterns';

const candle = (open: number, high: number, low: number, close: number): Candle => ({
  open,
  high,
  low,
  close,
});

/** The owner's example: most recent session first. */
const example = [
  candle(274.8, 280.4, 268.9, 273.25),
  candle(270.35, 277.85, 268.8, 275.65),
  candle(265, 273.8, 264.95, 269.75),
  candle(264.9, 272.2, 264.65, 270.35),
  candle(269.35, 270.55, 264.95, 265.65),
];

const ids = (candles: Candle[]) => scanCandlePatterns(candles).map((signal) => signal.id);

describe('scanCandlePatterns', () => {
  it('finds the bearish 3DR in the example, sell below the low', () => {
    // The pasted dark cloud formula also fired here: the close (273.25) is above the middle of
    // yesterday's body (273.00), so the corrected one does not.
    expect(scanCandlePatterns(example)).toEqual([
      { id: '3dr-ribassista', name: 'Setup ribassista 3DR', action: 'SELL', level: 268.9 },
    ]);
  });

  it('needs four sessions', () => {
    expect(scanCandlePatterns(example.slice(0, 3))).toEqual([]);
  });

  it('has unique ids', () => {
    const all = CANDLE_PATTERNS.map((pattern) => pattern.id);
    expect(new Set(all).size).toBe(all.length);
  });

  it('gives both sides of a boomer', () => {
    const signals = scanCandlePatterns([
      candle(100, 104, 98, 101),
      candle(100, 106, 96, 99),
      candle(100, 108, 94, 101),
      candle(100, 101, 99, 100.5),
    ]);
    expect(signals.filter((signal) => signal.id.startsWith('boomer'))).toEqual([
      { id: 'boomer-rialzista', name: 'Boomer (rottura al rialzo)', action: 'BUY', level: 104 },
      { id: 'boomer-ribassista', name: 'Boomer (rottura al ribasso)', action: 'SELL', level: 98 },
    ]);
  });

  it('finds the bearish Top when the session opens on its high', () => {
    const found = ids([
      candle(105, 105, 100, 102),
      candle(108, 109, 101, 103),
      candle(100, 104, 99, 103),
      candle(100, 104, 99, 103),
    ]);
    expect(found).toContain('top');
  });

  it('finds the bullish Bottom with float noise on open and low', () => {
    const found = ids([
      candle(100.10000000000001, 104, 100.1, 103),
      candle(98, 103, 97, 102),
      candle(100, 104, 99, 101),
      candle(100, 104, 99, 101),
    ]);
    expect(found).toContain('bottom');
  });

  it('finds the dark cloud cover below the middle of the previous body', () => {
    const found = ids([
      candle(111, 113, 104, 104.5),
      candle(100, 110, 99, 110),
      candle(100, 104, 99, 101),
      candle(100, 104, 99, 101),
    ]);
    expect(found).toContain('dark-cloud-cover');
  });

  it('tells the bearish 21-C from the bullish one by the last session', () => {
    const bearish = ids([
      candle(103, 110, 90, 97),
      candle(100, 105, 95, 102),
      candle(100, 104, 96, 100),
      candle(100, 101, 99, 100),
    ]);
    expect(bearish).toContain('21c-ribassista');
    expect(bearish).not.toContain('21c-rialzista');
  });
});
