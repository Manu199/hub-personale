import { hash, verify, type Options } from '@node-rs/argon2';

/**
 * OWASP-recommended Argon2id parameters: 19 MiB, 2 iterations, 1 lane (~15 ms on a PC).
 * Argon2id is the library default (its `Algorithm` const enum cannot be imported as a value
 * under `verbatimModuleSyntax`); password.test.ts pins the produced format.
 */
export const ARGON2_OPTIONS: Options = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

/** Never throws: a malformed hash simply does not match. */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}
