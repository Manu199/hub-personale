import { APP_TIMEZONE } from '@qg/shared';

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "2026-12-01T21:05": the value of an <input type="datetime-local"> in Italian time. */
export function toRomeInputValue(value: Date | string): string {
  const parts = Object.fromEntries(
    partsFormatter
      .formatToParts(typeof value === 'string' ? new Date(value) : value)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year ?? ''}-${parts.month ?? ''}-${parts.day ?? ''}T${parts.hour ?? ''}:${parts.minute ?? ''}`;
}

/**
 * The ISO instant for a datetime-local value read as Italian time, whatever the device's own
 * timezone. Returns null for an incomplete value.
 */
export function fromRomeInputValue(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number);
  const target = Date.UTC(y ?? 0, (mo ?? 1) - 1, d ?? 1, h ?? 0, mi ?? 0);
  // Start one hour off and correct by what Rome's clock shows; two passes settle across DST.
  let guess = target - 60 * 60 * 1000;
  for (let i = 0; i < 2; i += 1) {
    const shown = Date.parse(`${toRomeInputValue(new Date(guess))}:00Z`);
    guess += target - shown;
  }
  return new Date(guess).toISOString();
}

/** "2026-12-01" for today in Italy. */
export function romeToday(now: Date = new Date()): string {
  return toRomeInputValue(now).slice(0, 10);
}
