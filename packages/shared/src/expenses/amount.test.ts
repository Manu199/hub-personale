import { describe, expect, it } from 'vitest';
import { centsToInput, formatEuro, parseEuroAmount } from './amount';

describe('parseEuroAmount', () => {
  it('reads amounts as they are typed in Italy', () => {
    expect(parseEuroAmount('12')).toBe(1200);
    expect(parseEuroAmount('12,5')).toBe(1250);
    expect(parseEuroAmount('4,50 €')).toBe(450);
    expect(parseEuroAmount('€1.234,56')).toBe(123456);
    expect(parseEuroAmount('1.234')).toBe(123400);
    expect(parseEuroAmount('12.50')).toBe(1250);
    expect(parseEuroAmount('0,99')).toBe(99);
  });

  it('refuses what is not an amount', () => {
    for (const text of [
      '',
      'abc',
      '0',
      '1,2,3',
      '12,345',
      '1.23.4',
      '-5',
      '3/12',
      '2.000.000,00',
    ]) {
      expect(parseEuroAmount(text), text).toBeNull();
    }
  });

  it('formats cents back', () => {
    expect(formatEuro(123456).replace(/\s/g, ' ')).toBe('1.234,56 €');
    expect(centsToInput(1250)).toBe('12,50');
  });
});
