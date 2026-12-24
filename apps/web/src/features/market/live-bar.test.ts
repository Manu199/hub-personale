import { describe, expect, it } from 'vitest';
import { liveBar, type Bar } from './live-bar';

const at = (iso: string) => Date.parse(iso) / 1000;
const bar = (iso: string): Bar => ({ time: at(iso), open: 100, high: 102, low: 99, close: 101 });

describe('liveBar', () => {
  it('grows the last bar while its time lasts', () => {
    const last = bar('2026-12-21T15:00:00Z');
    expect(liveBar(last, '1d', 103, at('2026-12-21T15:04:59Z'))).toEqual({
      ...last,
      high: 103,
      close: 103,
    });
    expect(liveBar(last, '1d', 98, at('2026-12-21T15:02:00Z'))).toMatchObject({
      open: 100,
      high: 102,
      low: 98,
      close: 98,
    });
  });

  it('starts a new bar when the time is over, at a round time', () => {
    const last = bar('2026-12-21T15:00:00Z');
    expect(liveBar(last, '1d', 103, at('2026-12-21T15:05:07Z'))).toEqual({
      time: at('2026-12-21T15:05:00Z'),
      open: 103,
      high: 103,
      low: 103,
      close: 103,
    });
    expect(liveBar(last, '5d', 103, at('2026-12-21T15:05:07Z'))?.time).toBe(last.time);
  });

  it('keeps one bar a day and one a week in the longer periods', () => {
    const monday = bar('2026-12-21T14:30:00Z');
    expect(liveBar(monday, '1mo', 103, at('2026-12-21T20:59:00Z'))?.time).toBe(monday.time);
    expect(liveBar(monday, '1y', 103, at('2026-12-22T14:31:00Z'))?.open).toBe(103);
    expect(liveBar(monday, '5y', 103, at('2026-12-27T20:00:00Z'))?.time).toBe(monday.time);
    expect(liveBar(monday, '5y', 103, at('2026-12-28T14:31:00Z'))?.open).toBe(103);
  });

  it('ignores a price older than the bar', () => {
    expect(liveBar(bar('2026-12-21T15:00:00Z'), '1d', 103, at('2026-12-21T14:59:00Z'))).toBeNull();
  });
});
