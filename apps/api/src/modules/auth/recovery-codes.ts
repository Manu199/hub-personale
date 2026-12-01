import { randomInt } from 'node:crypto';
import { RECOVERY_CODE_COUNT } from '@qg/shared';
import { sha256Hex } from '../../lib/crypto';

/** Crockford base32: no I, L, O, U, so codes cannot be misread when copied from paper. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const GROUPS = 3;
const GROUP_LENGTH = 4;

/** `7K3M-Q9XA-2HTD`: 12 symbols × 5 bits = 60 bits of entropy each. */
export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  const codes = new Set<string>();
  while (codes.size < count) {
    const groups = Array.from({ length: GROUPS }, () =>
      Array.from({ length: GROUP_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''),
    );
    codes.add(groups.join('-'));
  }
  return [...codes];
}

/** Accepts what a human might type: lower case, spaces, missing dashes, O for 0, I/L for 1. */
export function normalizeRecoveryCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
}

/** Codes are stored as SHA-256: they carry enough entropy that a slow hash is unnecessary. */
export function hashRecoveryCode(input: string): string {
  return sha256Hex(normalizeRecoveryCode(input));
}
