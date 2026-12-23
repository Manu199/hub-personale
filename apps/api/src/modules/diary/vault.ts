import { hkdfSync, randomBytes } from 'node:crypto';
import { hashRaw } from '@node-rs/argon2';
import { eq } from 'drizzle-orm';
import type { VaultStatus, VaultUnlock } from '@qg/shared';
import type { DrizzleDb } from '../../db/client';
import { vault } from '../../db/schema';
import { seal, unseal } from '../../lib/crypto';
import { AppError } from '../../lib/errors';
import { base32Encode } from '../../lib/totp';

/**
 * Key management for private diary entries.
 *
 * A random 256-bit data key (DEK) encrypts entries. It is stored twice, each copy sealed with a
 * key-encryption key (KEK): one derived from the passphrase (Argon2id, 64 MiB — slow on purpose,
 * the passphrase is the only secret), one derived from a random recovery key (HKDF: it already has
 * 160 bits of entropy). Changing the passphrase re-seals the DEK, never the entries.
 *
 * Unlocking keeps the DEK in memory only, bound to one login session, for 10 minutes of activity.
 */

export const VAULT_UNLOCK_TTL_MS = 10 * 60 * 1000;
const MAX_UNLOCK_FAILURES = 5;
const UNLOCK_LOCKOUT_MS = 15 * 60 * 1000;
const DEK_CONTEXT = 'qg:vault:dek:v1';

interface KdfParams {
  algorithm: 'argon2id';
  memoryCost: number;
  timeCost: number;
  parallelism: number;
}

const DEFAULT_KDF: KdfParams = {
  algorithm: 'argon2id',
  memoryCost: 65_536,
  timeCost: 3,
  parallelism: 1,
};

interface UnlockedKey {
  dek: Buffer;
  expiresAt: number;
}

interface Failures {
  count: number;
  lockedUntil: number;
}

export interface VaultServiceDeps {
  db: DrizzleDb;
  now: () => number;
}

export class VaultService {
  private readonly unlocked = new Map<string, UnlockedKey>();
  private readonly failures = new Map<string, Failures>();

  constructor(private readonly deps: VaultServiceDeps) {}

  private row() {
    return this.deps.db.select().from(vault).where(eq(vault.id, 1)).get();
  }

  status(sessionId: string): VaultStatus {
    const key = this.activeKey(sessionId, false);
    return {
      configured: this.row() !== undefined,
      unlocked: key !== null,
      unlockedUntil: key ? new Date(key.expiresAt).toISOString() : null,
    };
  }

  /** First-time setup: returns the recovery key (shown once) and leaves the vault unlocked. */
  async setup(sessionId: string, passphrase: string): Promise<string> {
    if (this.row()) {
      throw new AppError(409, 'CONFLICT', 'La cassaforte delle voci private è già configurata.');
    }
    const dek = randomBytes(32);
    const salt = randomBytes(16);
    const recoveryKey = formatRecoveryKey(randomBytes(20));
    const now = new Date(this.deps.now());
    this.deps.db
      .insert(vault)
      .values({
        id: 1,
        kdfSalt: salt.toString('base64'),
        kdfParams: DEFAULT_KDF,
        dekByPassphrase: seal(
          dek.toString('base64'),
          await passphraseKey(passphrase, salt, DEFAULT_KDF),
          DEK_CONTEXT,
        ),
        dekByRecoveryKey: seal(dek.toString('base64'), recoveryKeyKey(recoveryKey), DEK_CONTEXT),
        createdAt: now,
        updatedAt: now,
      })
      .run();
    this.remember(sessionId, dek);
    return recoveryKey;
  }

  async unlock(sessionId: string, input: VaultUnlock): Promise<VaultStatus> {
    const row = this.requireRow();
    this.assertNotLocked(sessionId);

    let dek: Buffer | null;
    try {
      const sealed = 'passphrase' in input ? row.dekByPassphrase : row.dekByRecoveryKey;
      const kek =
        'passphrase' in input
          ? await passphraseKey(
              input.passphrase,
              Buffer.from(row.kdfSalt, 'base64'),
              row.kdfParams as KdfParams,
            )
          : recoveryKeyKey(input.recoveryKey);
      dek = Buffer.from(unseal(sealed, kek, DEK_CONTEXT), 'base64');
    } catch {
      dek = null;
    }
    // Checked again: other attempts sent at the same moment may have used up the tries.
    this.assertNotLocked(sessionId);

    if (dek === null) {
      const now = this.deps.now();
      const failure = this.failures.get(sessionId);
      // After an expired lockout the count starts again from scratch.
      const expiredLock =
        failure !== undefined && failure.lockedUntil > 0 && failure.lockedUntil <= now;
      const count = (expiredLock ? 0 : (failure?.count ?? 0)) + 1;
      this.failures.set(sessionId, {
        count: count >= MAX_UNLOCK_FAILURES ? 0 : count,
        lockedUntil: count >= MAX_UNLOCK_FAILURES ? now + UNLOCK_LOCKOUT_MS : 0,
      });
      throw new AppError(
        401,
        'INVALID_CREDENTIALS',
        'passphrase' in input ? 'Passphrase non corretta.' : 'Chiave di recupero non corretta.',
      );
    }
    this.failures.delete(sessionId);
    this.remember(sessionId, dek);
    return this.status(sessionId);
  }

  private assertNotLocked(sessionId: string): void {
    const remaining = (this.failures.get(sessionId)?.lockedUntil ?? 0) - this.deps.now();
    if (remaining <= 0) return;
    throw new AppError(
      429,
      'RATE_LIMITED',
      `Troppi tentativi sbagliati: riprova tra ${String(Math.ceil(remaining / 60_000))} minuti.`,
      Math.ceil(remaining / 1000),
    );
  }

  lock(sessionId: string): void {
    this.unlocked.delete(sessionId);
  }

  /** Re-seals the data key with a new passphrase (vault must be unlocked). */
  async changePassphrase(sessionId: string, newPassphrase: string): Promise<void> {
    const dek = this.requireKey(sessionId);
    const salt = randomBytes(16);
    this.deps.db
      .update(vault)
      .set({
        kdfSalt: salt.toString('base64'),
        kdfParams: DEFAULT_KDF,
        dekByPassphrase: seal(
          dek.toString('base64'),
          await passphraseKey(newPassphrase, salt, DEFAULT_KDF),
          DEK_CONTEXT,
        ),
        updatedAt: new Date(this.deps.now()),
      })
      .where(eq(vault.id, 1))
      .run();
  }

  /** A new recovery key (the old one stops working). Vault must be unlocked. */
  newRecoveryKey(sessionId: string): string {
    const dek = this.requireKey(sessionId);
    const recoveryKey = formatRecoveryKey(randomBytes(20));
    this.deps.db
      .update(vault)
      .set({
        dekByRecoveryKey: seal(dek.toString('base64'), recoveryKeyKey(recoveryKey), DEK_CONTEXT),
        updatedAt: new Date(this.deps.now()),
      })
      .where(eq(vault.id, 1))
      .run();
    return recoveryKey;
  }

  /** The data key for this session, or null when locked. Using it extends the unlock window. */
  key(sessionId: string): Buffer | null {
    return this.activeKey(sessionId, true)?.dek ?? null;
  }

  /** Like `key`, but throws VAULT_LOCKED (423) for actions that need the content. */
  requireKey(sessionId: string): Buffer {
    const key = this.key(sessionId);
    if (key) return key;
    if (!this.row()) {
      throw new AppError(
        409,
        'CONFLICT',
        'Configura prima la passphrase delle voci private (Diario → Voci private).',
      );
    }
    throw new AppError(
      423,
      'VAULT_LOCKED',
      'Le voci private sono bloccate: sbloccale con la passphrase.',
    );
  }

  /** Key material as stored, for a lossless export (it is only usable with the passphrase). */
  exportMaterial() {
    const row = this.row();
    if (!row) return null;
    return {
      kdfSalt: row.kdfSalt,
      kdfParams: row.kdfParams,
      dekByPassphrase: row.dekByPassphrase,
      dekByRecoveryKey: row.dekByRecoveryKey,
    };
  }

  /** Installs key material from an export, if this instance has no vault yet. */
  importMaterial(material: NonNullable<ReturnType<VaultService['exportMaterial']>>): boolean {
    if (this.row()) return false;
    const now = new Date(this.deps.now());
    this.deps.db
      .insert(vault)
      .values({ id: 1, ...material, createdAt: now, updatedAt: now })
      .run();
    return true;
  }

  cleanup(): void {
    const now = this.deps.now();
    for (const [sessionId, key] of this.unlocked) {
      if (key.expiresAt <= now) this.unlocked.delete(sessionId);
    }
    for (const [sessionId, failure] of this.failures) {
      if (failure.lockedUntil <= now && failure.count === 0) this.failures.delete(sessionId);
    }
  }

  private requireRow() {
    const row = this.row();
    if (!row) {
      throw new AppError(409, 'CONFLICT', 'La cassaforte delle voci private non è configurata.');
    }
    return row;
  }

  private remember(sessionId: string, dek: Buffer): void {
    this.unlocked.set(sessionId, { dek, expiresAt: this.deps.now() + VAULT_UNLOCK_TTL_MS });
  }

  private activeKey(sessionId: string, slide: boolean): UnlockedKey | null {
    const key = this.unlocked.get(sessionId);
    const now = this.deps.now();
    if (!key) return null;
    if (key.expiresAt <= now) {
      this.unlocked.delete(sessionId);
      return null;
    }
    if (slide) key.expiresAt = now + VAULT_UNLOCK_TTL_MS;
    return key;
  }
}

async function passphraseKey(passphrase: string, salt: Buffer, params: KdfParams): Promise<Buffer> {
  return hashRaw(passphrase, {
    memoryCost: params.memoryCost,
    timeCost: params.timeCost,
    parallelism: params.parallelism,
    outputLen: 32,
    salt,
  });
}

function recoveryKeyKey(recoveryKey: string): Buffer {
  const normalized = recoveryKey.toUpperCase().replace(/[\s-]/g, '');
  return Buffer.from(hkdfSync('sha256', normalized, 'qg-vault', 'recovery-key', 32));
}

/** 160 random bits as 8 groups of base32: `ABCD-EFGH-…`. */
function formatRecoveryKey(bytes: Buffer): string {
  return (base32Encode(bytes).match(/.{1,4}/g) ?? []).join('-');
}
