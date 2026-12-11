import { describe, expect, it } from 'vitest';
import {
  base32Decode,
  base32Encode,
  generateTotpSecret,
  hotp,
  totpAt,
  totpStep,
  totpUri,
  verifyTotp,
} from './totp';

// RFC 6238 appendix B uses the ASCII secret "12345678901234567890" with 8-digit codes.
const RFC_SECRET = Buffer.from('12345678901234567890', 'ascii');

describe('base32', () => {
  it('matches RFC 4648 test vectors', () => {
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    expect(base32Encode(Buffer.from('f'))).toBe('MY');
    expect(base32Decode('MZXW6YTBOI').toString()).toBe('foobar');
  });

  it('decodes leniently: lower case, spaces, dashes and padding', () => {
    expect(base32Decode('mzxw 6ytb-oi======').toString()).toBe('foobar');
  });

  it('rejects characters outside the alphabet', () => {
    expect(() => base32Decode('MZXW1')).toThrow(/Invalid base32/);
  });

  it('round-trips random secrets', () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Encode(base32Decode(secret))).toBe(secret);
  });
});

describe('HOTP / TOTP', () => {
  it.each([
    [59, '94287082'],
    [1_111_111_109, '07081804'],
    [1_111_111_111, '14050471'],
    [1_234_567_890, '89005924'],
    [2_000_000_000, '69279037'],
    [20_000_000_000, '65353130'],
  ])('RFC 6238 vector at t=%d → %s', (seconds, expected) => {
    expect(hotp(RFC_SECRET, totpStep(seconds * 1000), 8)).toBe(expected);
  });

  it('accepts the current code and ±1 step of drift, returning the matched step', () => {
    const secret = base32Encode(RFC_SECRET);
    const now = 1_234_567_890_000;
    expect(verifyTotp(secret, totpAt(secret, now), now)).toBe(totpStep(now));
    expect(verifyTotp(secret, totpAt(secret, now - 30_000), now)).toBe(totpStep(now) - 1);
    expect(verifyTotp(secret, totpAt(secret, now + 30_000), now)).toBe(totpStep(now) + 1);
  });

  it('rejects codes outside the window and malformed input', () => {
    const secret = base32Encode(RFC_SECRET);
    const now = 1_234_567_890_000;
    expect(verifyTotp(secret, totpAt(secret, now - 90_000), now)).toBeNull();
    expect(verifyTotp(secret, '12345', now)).toBeNull();
    expect(verifyTotp(secret, 'abcdef', now)).toBeNull();
  });

  it('tolerates spaces typed in the middle of a code', () => {
    const secret = base32Encode(RFC_SECRET);
    const now = 1_234_567_890_000;
    const code = totpAt(secret, now);
    expect(verifyTotp(secret, `${code.slice(0, 3)} ${code.slice(3)}`, now)).not.toBeNull();
  });
});

describe('totpUri', () => {
  it('builds the otpauth URI that authenticator apps expect', () => {
    const uri = totpUri('JBSWY3DPEHPK3PXP', 'QG · Quartier Generale', 'QG');
    expect(uri).toBe(
      'otpauth://totp/QG%20%C2%B7%20Quartier%20Generale%3AQG?secret=JBSWY3DPEHPK3PXP&issuer=QG+%C2%B7+Quartier+Generale&algorithm=SHA1&digits=6&period=30',
    );
  });
});
