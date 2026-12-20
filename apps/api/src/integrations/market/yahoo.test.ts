import { describe, expect, it } from 'vitest';
import { closedSessions, type YahooDailyChart } from './yahoo';

const row = (date: string, close: number) => ({
  date: new Date(date),
  open: close - 1,
  high: close + 2,
  low: close - 2,
  close,
});

const chart = (quotes: NonNullable<YahooDailyChart['quotes']>): YahooDailyChart => ({
  meta: {
    exchangeTimezoneName: 'Europe/Rome',
    currentTradingPeriod: {
      regular: {
        start: new Date('2026-12-18T08:00:00Z'),
        end: new Date('2026-12-18T16:30:00Z'),
      },
    },
  },
  quotes,
});

const quotes = [
  row('2026-12-16T08:00:00Z', 10),
  { date: new Date('2026-12-17T08:00:00Z'), open: null, high: null, low: null, close: null },
  row('2026-12-17T08:00:00Z', 11),
  row('2026-12-18T08:00:00Z', 12),
];

describe('closedSessions', () => {
  it('leaves out the session in progress', () => {
    const candles = closedSessions(chart(quotes), Date.parse('2026-12-18T11:00:00Z'));
    expect(candles.map((candle) => candle.date)).toEqual(['2026-12-16', '2026-12-17']);
  });

  it('keeps today once the regular session is over', () => {
    const candles = closedSessions(chart(quotes), Date.parse('2026-12-18T17:00:00Z'));
    expect(candles.map((candle) => [candle.date, candle.close])).toEqual([
      ['2026-12-16', 10],
      ['2026-12-17', 11],
      ['2026-12-18', 12],
    ]);
  });

  it('keeps one candle per day, the last one', () => {
    const candles = closedSessions(
      chart([...quotes, row('2026-12-18T15:59:00Z', 13)]),
      Date.parse('2026-12-19T09:00:00Z'),
    );
    expect(candles.at(-1)).toMatchObject({ date: '2026-12-18', close: 13 });
    expect(candles).toHaveLength(3);
  });
});
