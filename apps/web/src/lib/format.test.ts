import { describe, expect, it } from 'vitest';
import { formatBytes, formatDateTime, formatDuration } from './format';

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
