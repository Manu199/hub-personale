import { APP_LOCALE } from '@qg/shared';

const plain = new Intl.NumberFormat(APP_LOCALE, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
const signed = new Intl.NumberFormat(APP_LOCALE, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
  signDisplay: 'exceptZero',
});
const percent = new Intl.NumberFormat(APP_LOCALE, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
});

/** "201,35 $", "14,50 €"; pence ("GBp") and unknown codes fall back to the number + code. */
export function formatPrice(value: number, currency: string | null): string {
  if (currency && /^[A-Z]{3}$/.test(currency)) {
    try {
      return new Intl.NumberFormat(APP_LOCALE, {
        style: 'currency',
        currency,
        // "$" rather than "USD".
        currencyDisplay: 'narrowSymbol',
        minimumFractionDigits: 2,
        maximumFractionDigits: value < 10 ? 4 : 2,
      }).format(value);
    } catch {
      // Unknown currency code: fall through.
    }
  }
  return `${plain.format(value)}${currency ? ` ${currency}` : ''}`;
}

export function formatChange(value: number): string {
  return signed.format(value);
}

export function formatPercent(value: number | null): string {
  return value === null ? '—' : `${percent.format(value)}%`;
}

/** A decimal string from the server ("1601.45") as euros: "1.601,45 €". */
export function formatEur(value: string | null, options: { signed?: boolean } = {}): string {
  if (value === null) return '—';
  return new Intl.NumberFormat(APP_LOCALE, {
    style: 'currency',
    currency: 'EUR',
    signDisplay: options.signed ? 'exceptZero' : 'auto',
  }).format(Number(value));
}

export function formatDecimal(value: string): string {
  return new Intl.NumberFormat(APP_LOCALE, { maximumFractionDigits: 10 }).format(Number(value));
}
