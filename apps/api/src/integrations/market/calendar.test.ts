import { describe, expect, it } from 'vitest';
import { easterSunday, exchangeFor, exchangeStatus } from './calendar';

const rome = (iso: string) => Date.parse(iso);

describe('exchange calendar', () => {
  it('computes Easter', () => {
    expect(easterSunday(2026).toString()).toBe('2026-04-05');
    expect(easterSunday(2027).toString()).toBe('2027-03-28');
    expect(easterSunday(2025).toString()).toBe('2025-04-20');
  });

  it('maps symbols to exchanges', () => {
    expect(exchangeFor('AAPL')).toBe('US');
    expect(exchangeFor('BRK.B')).toBe('US');
    expect(exchangeFor('ENI.MI')).toBe('MIL');
    expect(exchangeFor('VWCE.DE')).toBe('XETRA');
    expect(exchangeFor('^GSPC')).toBeNull();
    expect(exchangeFor('EURUSD=X')).toBeNull();
    expect(exchangeFor('VOD.L')).toBeNull();
  });

  it('knows Wall Street hours in Italian time, also when the DST changes differ', () => {
    // Wednesday 2 December 2026, 16:00 in Italy = 10:00 in New York.
    expect(exchangeStatus('US', rome('2026-12-02T16:00:00+01:00'))).toEqual({
      state: 'open',
      detail: 'Chiude alle 22:00',
    });
    expect(exchangeStatus('US', rome('2026-12-02T12:00:00+01:00'))).toEqual({
      state: 'pre',
      detail: 'Apre alle 15:30',
    });
    expect(exchangeStatus('US', rome('2026-12-02T23:00:00+01:00'))).toEqual({
      state: 'post',
      detail: 'After-hours fino alle 02:00',
    });
    // 16 March 2027: the US has moved to summer time, Italy not yet: opens at 14:30 Italian time.
    expect(exchangeStatus('US', rome('2027-03-16T12:00:00+01:00')).detail).toBe('Apre alle 14:30');
  });

  it('skips weekends and holidays, and closes early when it should', () => {
    // Saturday → opens Monday.
    expect(exchangeStatus('MIL', rome('2026-12-05T10:00:00+01:00'))).toEqual({
      state: 'closed',
      detail: 'Apre lunedì alle 09:00',
    });
    // Christmas Eve 2026 (Thursday): Milan closed until Monday 28 (24, 25 holidays; 26-27 weekend).
    expect(exchangeStatus('MIL', rome('2026-12-24T10:00:00+01:00'))).toEqual({
      state: 'closed',
      detail: 'Vigilia di Natale. Apre lunedì alle 09:00',
    });
    // Good Friday 2026 (3 April) for Wall Street.
    expect(exchangeStatus('US', rome('2026-04-03T16:00:00+02:00')).detail).toMatch(
      /^Venerdì Santo\. Apre/,
    );
    // Day after Thanksgiving 2026 (27 November): closes at 13:00 New York = 19:00 Italy.
    expect(exchangeStatus('US', rome('2026-11-27T16:00:00+01:00')).detail).toBe(
      'Chiude alle 19:00',
    );
    // Ferragosto: Milan closed, Xetra open.
    expect(exchangeStatus('MIL', rome('2025-08-15T10:00:00+02:00')).state).toBe('closed');
    expect(exchangeStatus('XETRA', rome('2025-08-15T10:00:00+02:00')).state).toBe('open');
  });
});
