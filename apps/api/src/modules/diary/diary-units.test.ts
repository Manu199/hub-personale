import { describe, expect, it } from 'vitest';
import { UUID_PATTERN, uuidv7 } from '../../lib/ids';
import { fileStampInRome, isoInRome, localDateOf } from '../../lib/time';
import { buildFtsQuery, matchesAllTerms } from './search-query';

describe('uuidv7', () => {
  it('is a valid, time-ordered UUID v7', () => {
    const a = uuidv7(1_700_000_000_000);
    const b = uuidv7(1_700_000_000_001);
    expect(a).toMatch(UUID_PATTERN);
    expect(a[14]).toBe('7');
    expect(['8', '9', 'a', 'b']).toContain(a[19]);
    expect(a < b).toBe(true);
    expect(uuidv7()).not.toBe(uuidv7());
  });
});

describe('Italian dates', () => {
  it('uses the Italian day, not the UTC one', () => {
    expect(localDateOf(Date.UTC(2026, 11, 1, 23, 30))).toBe('2026-12-02'); // 00:30 in Rome
    expect(localDateOf(Date.UTC(2026, 6, 15, 21, 59))).toBe('2026-07-15'); // 23:59 summer time
  });

  it('formats ISO with the winter and summer offsets', () => {
    expect(isoInRome(Date.UTC(2026, 11, 1, 20, 5, 9))).toBe('2026-12-01T21:05:09+01:00');
    expect(isoInRome(Date.UTC(2026, 6, 15, 6, 30))).toBe('2026-07-15T08:30:00+02:00');
    expect(new Date(isoInRome(Date.UTC(2026, 2, 29, 1, 30))).getTime()).toBe(
      Date.UTC(2026, 2, 29, 1, 30),
    );
  });

  it('builds sortable file stamps', () => {
    expect(fileStampInRome(Date.UTC(2026, 11, 1, 20, 5))).toBe('2026-12-01 2105');
  });
});

describe('buildFtsQuery', () => {
  it.each([
    ['subnetting', '"subnetting"*'],
    ['Subnetting  IPv4', '"subnetting"* AND "ipv4"*'],
    ['"maschera di rete" vlan', '"maschera di rete" AND "vlan"*'],
    ['NOT OR NEAR( title:x ) "', '"not"* AND "or"* AND "near"* AND "title"* AND "x"*'],
    ['perché?', '"perché"*'],
  ])('%j → %s', (input, expected) => {
    expect(buildFtsQuery(input)).toBe(expected);
  });

  it('returns null when nothing is searchable', () => {
    expect(buildFtsQuery('  ?!  "" ')).toBeNull();
  });
});

describe('matchesAllTerms (private entries)', () => {
  const text = 'Perché il subnetting è utile: maschera di rete /24';
  it.each([
    ['perche subnet', true],
    ['SUBNET utile', true],
    ['"maschera di rete"', true],
    ['"rete di maschera"', false],
    ['vlan', false],
    ['net', false], // prefixes of words, not substrings
  ])('%j → %s', (query, expected) => {
    expect(matchesAllTerms(text, query)).toBe(expected);
  });
});
