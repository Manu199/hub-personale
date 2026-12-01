import { describe, expect, it } from 'vitest';
import { generateRecoveryCodes, hashRecoveryCode, normalizeRecoveryCode } from './recovery-codes';

describe('recovery codes', () => {
  it('generates 10 distinct, unambiguous codes', () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) {
      expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    }
  });

  it('normalizes what a human might type', () => {
    expect(normalizeRecoveryCode(' 7k3m q9xa-2htd ')).toBe('7K3MQ9XA2HTD');
    expect(normalizeRecoveryCode('O1IL')).toBe('0111');
  });

  it('hashes equivalent spellings to the same value', () => {
    expect(hashRecoveryCode('7K3M-Q9XA-2HTD')).toBe(hashRecoveryCode('7k3m q9xa 2htd'));
    expect(hashRecoveryCode('7K3M-Q9XA-2HTD')).not.toBe(hashRecoveryCode('7K3M-Q9XA-2HTE'));
  });
});
