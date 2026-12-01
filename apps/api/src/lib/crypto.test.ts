import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { randomToken, safeEqual, seal, sha256Hex, unseal } from './crypto';

const key = randomBytes(32);

describe('seal / unseal', () => {
  it('round-trips and produces a different ciphertext every time', () => {
    const a = seal('JBSWY3DPEHPK3PXP', key, 'ctx');
    const b = seal('JBSWY3DPEHPK3PXP', key, 'ctx');
    expect(a).not.toBe(b);
    expect(a.startsWith('v1.')).toBe(true);
    expect(unseal(a, key, 'ctx')).toBe('JBSWY3DPEHPK3PXP');
  });

  it('fails with the wrong key, the wrong context or tampered data', () => {
    const sealed = seal('secret', key, 'ctx');
    expect(() => unseal(sealed, randomBytes(32), 'ctx')).toThrow();
    expect(() => unseal(sealed, key, 'other-ctx')).toThrow();
    const parts = sealed.split('.');
    const tampered = [...parts.slice(0, 3), Buffer.from('xxxxxx').toString('base64url')].join('.');
    expect(() => unseal(tampered, key, 'ctx')).toThrow();
    expect(() => unseal('v2.a.b.c', key, 'ctx')).toThrow(/Invalid sealed value/);
  });
});

describe('helpers', () => {
  it('generates 256-bit URL-safe tokens', () => {
    const token = randomToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(token);
  });

  it('hashes with SHA-256 and compares in constant time', () => {
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});
