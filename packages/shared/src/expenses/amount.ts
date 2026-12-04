/** Largest single expense accepted: one million euro, in cents. */
export const EXPENSE_AMOUNT_MAX_CENTS = 100_000_000;

/**
 * Reads an amount in euro as people type it in Italy and returns cents, or null:
 *   "12" → 1200, "12,5" → 1250, "4,50 €" → 450, "€1.234,56" → 123456, "12.50" → 1250.
 * A single dot followed by one or two digits is a decimal point ("12.50"); otherwise dots
 * group thousands ("1.234").
 */
export function parseEuroAmount(input: string): number | null {
  let text = input
    .trim()
    .replace(/\s+/g, '')
    .replace(/^€|€$/g, '')
    .replace(/^eur|eur$/i, '');
  if (text === '' || !/^[\d.,]+$/.test(text)) return null;
  if (text.includes(',')) {
    // Italian: dots group thousands, the comma is the decimal separator.
    if (text.indexOf(',') !== text.lastIndexOf(',')) return null;
    const [whole = '', decimals = ''] = text.split(',');
    if (!/^\d{1,3}(\.\d{3})*$|^\d+$/.test(whole) || !/^\d{0,2}$/.test(decimals)) return null;
    text = `${whole.replace(/\./g, '')}.${decimals}`;
  } else if (/^\d+\.\d{1,2}$/.test(text)) {
    // "12.50": a decimal point.
  } else if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    text = text.replace(/\./g, '');
  } else if (!/^\d+$/.test(text)) {
    return null;
  }
  const [whole = '0', decimals = ''] = text.split('.');
  const cents = Number(whole) * 100 + Number(decimals.padEnd(2, '0') || '0');
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > EXPENSE_AMOUNT_MAX_CENTS) return null;
  return cents;
}

const euro = new Intl.NumberFormat('it-IT', {
  style: 'currency',
  currency: 'EUR',
  useGrouping: 'always',
});

/** 123456 → "1.234,56 €". */
export function formatEuro(cents: number): string {
  return euro.format(cents / 100);
}

/** 1250 → "12,50" (for an input field). */
export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}
