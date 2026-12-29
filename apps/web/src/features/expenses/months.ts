const monthFormat = new Intl.DateTimeFormat('it-IT', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const shortMonthFormat = new Intl.DateTimeFormat('it-IT', { month: 'short', timeZone: 'UTC' });

const monthNameFormat = new Intl.DateTimeFormat('it-IT', { month: 'long', timeZone: 'UTC' });

/** "2026-12" → "2026-11" (delta -1). */
export function shiftMonth(month: string, delta: number): string {
  const [year = 0, number = 1] = month.split('-').map(Number);
  const index = year * 12 + (number - 1) + delta;
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** "2026-12" → "dicembre 2026". */
export function monthLabel(month: string): string {
  return monthFormat.format(new Date(`${month}-01T00:00:00Z`));
}

/** "2026-12" → "dic". */
export function shortMonthLabel(month: string): string {
  return shortMonthFormat.format(new Date(`${month}-01T00:00:00Z`)).replace('.', '');
}

export function isMonth(value: string | null): value is string {
  return value !== null && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** "2026-12" → "dicembre". */
export function monthName(month: string): string {
  return monthNameFormat.format(new Date(`${month}-01T00:00:00Z`));
}

/** "2026-12" → "A dicembre", "2026-10" → "Ad ottobre". */
export function inMonth(month: string): string {
  const name = monthName(month);
  return `${/^[ao]/.test(name) ? 'Ad' : 'A'} ${name}`;
}
