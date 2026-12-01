import { APP_TIMEZONE } from '@qg/shared';

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function romeParts(ms: number) {
  const parts = Object.fromEntries(
    partsFormatter.formatToParts(new Date(ms)).map((part) => [part.type, part.value]),
  );
  return {
    year: parts.year ?? '0000',
    month: parts.month ?? '01',
    day: parts.day ?? '01',
    hour: parts.hour ?? '00',
    minute: parts.minute ?? '00',
    second: parts.second ?? '00',
  };
}

/** The calendar day in Italy for an instant: "2026-12-01". */
export function localDateOf(ms: number): string {
  const { year, month, day } = romeParts(ms);
  return `${year}-${month}-${day}`;
}

/** "2026-12-01T21:05:00+01:00": ISO 8601 with the Italian offset (readable in exported files). */
export function isoInRome(ms: number): string {
  const { year, month, day, hour, minute, second } = romeParts(ms);
  const wallClockAsUtc = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
  );
  const offsetMinutes = Math.round((wallClockAsUtc - Math.floor(ms / 1000) * 1000) / 60_000);
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const offset = `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  return `${year}-${month}-${day}T${hour}:${minute}:${second}${offset}`;
}

/** "2026-12-01 2105": prefix of exported file names, sorts chronologically. */
export function fileStampInRome(ms: number): string {
  const { year, month, day, hour, minute } = romeParts(ms);
  return `${year}-${month}-${day} ${hour}${minute}`;
}

/**
 * The instant at which Italian wall-clock time shows the given date and time (handles the
 * winter/summer offset). Used for file names like "2026-12-01 2105".
 */
export function fromRomeWallTime(date: string, hour: number, minute: number): number {
  const [year, month, day] = date.split('-').map(Number);
  const asUtc = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1, hour, minute);
  // Two passes converge on the right offset even across a DST change.
  let guess = asUtc - 60 * 60 * 1000;
  for (let i = 0; i < 2; i += 1) {
    const shown = Date.parse(isoInRome(guess).slice(0, 19) + 'Z');
    guess += asUtc - shown;
  }
  return guess;
}
