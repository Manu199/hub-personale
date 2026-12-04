import { CAPTURE_TOKEN_PREFIX, type CaptureToken, type CreatedCaptureToken } from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { randomToken, sha256Hex } from '../../lib/crypto';
import { AppError } from '../../lib/errors';

interface TokenRow {
  id: number;
  name: string;
  hint: string;
  created_at: number;
  last_used_at: number | null;
  last_used_ip: string | null;
}

/** At most this many tokens: one per device or automation is plenty. */
const MAX_TOKENS = 20;

function toToken(row: TokenRow): CaptureToken {
  return {
    id: row.id,
    name: row.name,
    hint: row.hint,
    createdAt: new Date(row.created_at).toISOString(),
    lastUsedAt: row.last_used_at === null ? null : new Date(row.last_used_at).toISOString(),
    lastUsedIp: row.last_used_ip,
  };
}

/**
 * Personal tokens for POST /api/capture (iOS Shortcuts, Tasker, a Telegram bot). Like the
 * session cookie, only the SHA-256 of the 256-bit secret is stored; the secret is shown once.
 * A token can only capture: it cannot read anything.
 */
export class CaptureTokenService {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly now: () => number,
  ) {}

  private get sqlite() {
    return this.database.sqlite;
  }

  list(): CaptureToken[] {
    const rows = this.sqlite
      .prepare(
        'SELECT id, name, hint, created_at, last_used_at, last_used_ip FROM capture_tokens ORDER BY id',
      )
      .all() as TokenRow[];
    return rows.map(toToken);
  }

  create(name: string): CreatedCaptureToken {
    const count = this.sqlite.prepare('SELECT COUNT(*) AS n FROM capture_tokens').get() as {
      n: number;
    };
    if (count.n >= MAX_TOKENS) {
      throw new AppError(
        400,
        'BAD_REQUEST',
        `Hai già ${String(MAX_TOKENS)} token: revocane uno che non usi più.`,
      );
    }
    const secret = `${CAPTURE_TOKEN_PREFIX}${randomToken(32)}`;
    const result = this.sqlite
      .prepare(
        'INSERT INTO capture_tokens (name, token_hash, hint, created_at) VALUES (?, ?, ?, ?)',
      )
      .run(name, sha256Hex(secret), `${secret.slice(0, 8)}…`, this.now());
    const row = this.sqlite
      .prepare(
        'SELECT id, name, hint, created_at, last_used_at, last_used_ip FROM capture_tokens WHERE id = ?',
      )
      .get(result.lastInsertRowid) as TokenRow;
    return { token: toToken(row), secret };
  }

  revoke(id: number): void {
    const result = this.sqlite.prepare('DELETE FROM capture_tokens WHERE id = ?').run(id);
    if (result.changes === 0) throw new AppError(404, 'NOT_FOUND', 'Token non trovato.');
  }

  /** The token behind an `Authorization: Bearer …` header, or null. Records the use. */
  authenticate(secret: string, ip: string): CaptureToken | null {
    if (!secret.startsWith(CAPTURE_TOKEN_PREFIX) || secret.length > 100) return null;
    const row = this.sqlite
      .prepare(
        'SELECT id, name, hint, created_at, last_used_at, last_used_ip FROM capture_tokens WHERE token_hash = ?',
      )
      .get(sha256Hex(secret)) as TokenRow | undefined;
    if (!row) return null;
    const now = this.now();
    this.sqlite
      .prepare('UPDATE capture_tokens SET last_used_at = ?, last_used_ip = ? WHERE id = ?')
      .run(now, ip, row.id);
    return toToken({ ...row, last_used_at: now, last_used_ip: ip });
  }
}
