import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password';

describe('password hashing', () => {
  it('produces Argon2id hashes with the OWASP parameters and a random salt', async () => {
    const first = await hashPassword('una-password-lunga');
    const second = await hashPassword('una-password-lunga');
    expect(first.startsWith('$argon2id$v=19$m=19456,t=2,p=1$')).toBe(true);
    expect(first).not.toBe(second);
  });

  it('verifies the right password only', async () => {
    const stored = await hashPassword('una-password-lunga');
    expect(await verifyPassword(stored, 'una-password-lunga')).toBe(true);
    expect(await verifyPassword(stored, 'una-password-Lunga')).toBe(false);
  });

  it('treats a malformed hash as a mismatch instead of crashing', async () => {
    expect(await verifyPassword('not-a-hash', 'qualsiasi')).toBe(false);
  });
});
