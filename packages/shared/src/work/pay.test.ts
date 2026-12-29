import { describe, expect, it } from 'vitest';
import { parseSheetNumber, workPay } from './pay';

const totals = (values: Record<string, string>) =>
  Object.entries(values).map(([cell, value]) => ({ cell, value }));

describe('pay of the worked hours', () => {
  it('reads the amounts as the sheet writes them', () => {
    expect(parseSheetNumber('€ 1.765,38')).toBe(1765.38);
    expect(parseSheetNumber('1.044,00 €')).toBe(1044);
    expect(parseSheetNumber('10,20451')).toBe(10.20451);
    expect(parseSheetNumber('-3,50 €')).toBe(-3.5);
    expect(parseSheetNumber('')).toBeNull();
    expect(parseSheetNumber('€ ')).toBeNull();
  });

  it('follows the hours, not the monthly salary', () => {
    const sheet = totals({
      G16: '€ 10,00000',
      G19: '0,00',
      G20: '€ 1.700,00',
      G21: '€ 0,00',
      G23: '€ 1.360,00',
    });
    const day = (n: number) => ({ date: `2026-10-0${String(n)}`, minutes: 480 });
    expect(workPay({ month: '2026-10', totalMinutes: 480, days: [day(1)], totals: sheet })).toEqual(
      { grossCents: 8000, netCents: 6400 },
    );
    expect(
      workPay({ month: '2026-10', totalMinutes: 960, days: [day(1), day(2)], totals: sheet }),
    ).toEqual({ grossCents: 16000, netCents: 12800 });
    expect(workPay({ month: '2026-10', totalMinutes: 0, days: [], totals: sheet })).toEqual({
      grossCents: 0,
      netCents: 0,
    });
  });

  it('never pays overtime, holidays and Sundays twice', () => {
    // 8 ordinary hours, 2 of overtime (27), a Sunday of 4 (56), a public holiday of 3 (48.30).
    expect(
      workPay({
        month: '2026-12',
        totalMinutes: 17 * 60,
        days: [
          { date: '2026-12-04', minutes: 600 },
          { date: '2026-12-06', minutes: 240 },
          { date: '2026-12-08', minutes: 180 },
        ],
        totals: totals({ G16: '10,00', G19: '5,00', G21: '€ 131,30' }),
      }),
    ).toEqual({ grossCents: 21130, netCents: null });
    // A holiday that falls on Sunday is already in G19; Easter is not.
    expect(
      workPay({
        month: '2026-11',
        totalMinutes: 240,
        days: [{ date: '2026-11-01', minutes: 240 }],
        totals: totals({ G16: '10,00', G19: '4,00', G21: '64,40' }),
      })?.grossCents,
    ).toBe(6440);
    expect(
      workPay({
        month: '2026-04',
        totalMinutes: 240,
        days: [{ date: '2026-04-05', minutes: 240 }],
        totals: totals({ G16: '10,00', G19: '0,00', G21: '56,00' }),
      })?.grossCents,
    ).toBe(5600);
  });

  it('keeps the thirteenth month out of the December share', () => {
    const december = (extra: Record<string, string>) =>
      workPay({
        month: '2026-12',
        totalMinutes: 480,
        days: [{ date: '2026-12-01', minutes: 480 }],
        totals: totals({ G16: '10,00', G19: '0,00', G21: '0,00', ...extra }),
      });
    expect(december({ G20: '1.700,00', G23: '1.360,00', G27: '0,00' })?.netCents).toBe(6400);
    // 400 of thirteenth: 400 × 0.9051 × 0.77 = 278.77 net.
    expect(december({ G20: '2.100,00', G23: '1.638,77', G27: '400,00' })?.netCents).toBe(6400);
  });

  it('says nothing without the hourly pay', () => {
    expect(workPay({ month: '2026-10', totalMinutes: 480, days: [], totals: [] })).toBeNull();
  });
});
