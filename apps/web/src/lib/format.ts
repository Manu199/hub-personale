import { APP_LOCALE, APP_TIMEZONE } from '@qg/shared';

const dateTimeFormatter = new Intl.DateTimeFormat(APP_LOCALE, {
  timeZone: APP_TIMEZONE,
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** "1 dic 2026, 21:05" in Italian time, whatever the device's timezone. */
export function formatDateTime(value: Date | string): string {
  return dateTimeFormatter.format(typeof value === 'string' ? new Date(value) : value);
}

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const;

/** Human-readable size with Italian decimals: 1536 → "1,5 KB". */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1;
  return `${new Intl.NumberFormat(APP_LOCALE, { maximumFractionDigits: digits }).format(value)} ${BYTE_UNITS[unit]}`;
}

/** Compact duration for uptimes: 59 → "59 s", 3725 → "1 h 2 min", 90061 → "1 g 1 h". */
export function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '—';
  const s = Math.floor(totalSeconds);
  const days = Math.floor(s / 86_400);
  const hours = Math.floor((s % 86_400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  if (days > 0) return hours > 0 ? `${days} g ${hours} h` : `${days} g`;
  if (hours > 0) return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`;
  if (minutes > 0) return `${minutes} min`;
  return `${s} s`;
}

const longDateFormatter = new Intl.DateTimeFormat(APP_LOCALE, {
  timeZone: APP_TIMEZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** "martedì 1 dicembre 2026". */
export function formatLongDate(value: Date): string {
  return longDateFormatter.format(value);
}

const timeFormatter = new Intl.DateTimeFormat(APP_LOCALE, {
  timeZone: APP_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
});

/** "21:05" in Italian time. */
export function formatTime(value: Date): string {
  return timeFormatter.format(value);
}

const hourFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: APP_TIMEZONE,
  hour: 'numeric',
  hourCycle: 'h23',
});

/**
 * "Buonanotte" (0–5), "Buongiorno" (5–13), "Buon pomeriggio" (13–18), "Buonasera" (18–24), in
 * Italian time.
 */
export function greetingFor(value: Date): string {
  const hour = Number(hourFormatter.format(value));
  if (hour < 5) return 'Buonanotte';
  if (hour < 13) return 'Buongiorno';
  if (hour < 18) return 'Buon pomeriggio';
  return 'Buonasera';
}

const relativeFormatter = new Intl.RelativeTimeFormat(APP_LOCALE, { numeric: 'auto' });

/** "adesso", "5 minuti fa", "ieri", "3 giorni fa" relative to `now`. */
export function formatRelative(value: Date | string, now: Date = new Date()): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  const seconds = Math.round((date.getTime() - now.getTime()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 45) return 'adesso';
  if (abs < 3600) return relativeFormatter.format(Math.round(seconds / 60), 'minute');
  if (abs < 86_400) return relativeFormatter.format(Math.round(seconds / 3600), 'hour');
  if (abs < 30 * 86_400) return relativeFormatter.format(Math.round(seconds / 86_400), 'day');
  return formatDateTime(date);
}

const shortDateFormatter = new Intl.DateTimeFormat(APP_LOCALE, {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** A calendar date ("2026-12-07") as "lun 7 dic 2026" (no time zone involved). */
export function formatCalendarDate(date: string): string {
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number);
  return shortDateFormatter.format(new Date(Date.UTC(year, month - 1, day)));
}

/**
 * When something happens: "lun 7 dic 2026, 18:00" for instants, "lun 7 dic 2026" for dates
 * (`allDay`), in Italian time.
 */
export function formatWhen(value: string, allDay: boolean): string {
  return allDay ? formatCalendarDate(value.slice(0, 10)) : formatDateTime(value);
}
