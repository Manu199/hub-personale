import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  formatDateTime,
  formatDuration,
  formatLongDate,
  formatRelative,
  formatTime,
  greetingFor,
} from './format';

describe('formatBytes', () => {
  it.each([
    [0, '0 B'],
    [512, '512 B'],
    [1536, '1,5 KB'],
    [37_088, '36,2 KB'],
    [150 * 1024 * 1024, '150 MB'],
    [2.5 * 1024 ** 3, '2,5 GB'],
  ])('%d → %s', (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
  });

  it('shows a dash for impossible values', () => {
    expect(formatBytes(-1)).toBe('—');
    expect(formatBytes(Number.NaN)).toBe('—');
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0 s'],
    [59, '59 s'],
    [60, '1 min'],
    [3600, '1 h'],
    [3725, '1 h 2 min'],
    [86_400, '1 g'],
    [90_061, '1 g 1 h'],
  ])('%d s → %s', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });
});

describe('formatDateTime', () => {
  it('always uses Italian time, in winter (UTC+1)…', () => {
    expect(formatDateTime('2026-12-01T20:05:00.000Z')).toBe('1 dic 2026, 21:05');
  });

  it('…and in summer (UTC+2)', () => {
    expect(formatDateTime(new Date('2026-07-15T06:30:00.000Z'))).toBe('15 lug 2026, 08:30');
  });
});

describe('formatLongDate / formatTime', () => {
  it('formats in Italian, in Italian time', () => {
    const date = new Date('2026-12-01T22:30:00.000Z'); // 23:30 in Rome
    expect(formatLongDate(date)).toBe('martedì 1 dicembre 2026');
    expect(formatTime(date)).toBe('23:30');
  });
});

describe('greetingFor', () => {
  it.each([
    ['2026-12-01T05:00:00.000Z', 'Buongiorno'], // 06:00 Rome
    ['2026-12-01T11:59:00.000Z', 'Buongiorno'], // 12:59
    ['2026-12-01T12:00:00.000Z', 'Buon pomeriggio'], // 13:00
    ['2026-12-01T17:00:00.000Z', 'Buonasera'], // 18:00
    ['2026-12-01T22:59:00.000Z', 'Buonasera'], // 23:59
    ['2026-12-01T23:00:00.000Z', 'Buonanotte'], // 00:00
    ['2026-12-01T03:59:00.000Z', 'Buonanotte'], // 04:59
  ])('%s → %s', (iso, expected) => {
    expect(greetingFor(new Date(iso))).toBe(expected);
  });
});

describe('formatRelative', () => {
  const now = new Date('2026-12-01T20:00:00.000Z');
  it.each([
    ['2026-12-01T19:59:40.000Z', 'adesso'],
    ['2026-12-01T19:55:00.000Z', '5 minuti fa'],
    ['2026-12-01T17:00:00.000Z', '3 ore fa'],
    ['2026-11-30T20:00:00.000Z', 'ieri'],
    ['2026-11-28T20:00:00.000Z', '3 giorni fa'],
  ])('%s → %s', (iso, expected) => {
    expect(formatRelative(iso, now)).toBe(expected);
  });
});
