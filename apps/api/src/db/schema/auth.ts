import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { LOGIN_OUTCOMES } from '@qg/shared';

/**
 * The single user's credentials. Exactly one row (id = 1), created by the migration.
 * `passwordHash` NULL means "use QG_PASSWORD_HASH from .env" (first start, or after a reset).
 */
export const authState = sqliteTable(
  'auth_state',
  {
    id: integer('id').primaryKey(),
    passwordHash: text('password_hash'),
    passwordChangedAt: integer('password_changed_at', { mode: 'timestamp_ms' }),
    /** SHA-256 of the hash in use at the last start: when it changes, every session is revoked. */
    passwordFingerprint: text('password_fingerprint'),
    /** TOTP secret, AES-256-GCM encrypted with QG_SECRET_KEY. */
    totpSecretEnc: text('totp_secret_enc'),
    totpEnabledAt: integer('totp_enabled_at', { mode: 'timestamp_ms' }),
    /** Last accepted TOTP time step: a code can never be used twice. */
    totpLastStep: integer('totp_last_step'),
  },
  (table) => [check('auth_state_single_row', sql`${table.id} = 1`)],
);

/** One-time 2FA recovery codes (only their SHA-256 is stored). */
export const recoveryCodes = sqliteTable('recovery_codes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  codeHash: text('code_hash').notNull().unique(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  usedAt: integer('used_at', { mode: 'timestamp_ms' }),
});

/** Logged-in devices. `id` is the SHA-256 of the cookie token: a DB leak exposes no usable token. */
export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' }).notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    remember: integer('remember', { mode: 'boolean' }).notNull(),
    ip: text('ip').notNull(),
    userAgent: text('user_agent').notNull(),
  },
  (table) => [index('sessions_expires_at_idx').on(table.expiresAt)],
);

/** Every login attempt, shown in Settings → Accessi. */
export const loginLogs = sqliteTable(
  'login_logs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    at: integer('at', { mode: 'timestamp_ms' }).notNull(),
    ip: text('ip').notNull(),
    userAgent: text('user_agent').notNull(),
    outcome: text('outcome', { enum: LOGIN_OUTCOMES }).notNull(),
  },
  (table) => [index('login_logs_at_idx').on(table.at)],
);

/** Progressive lockout state per client IP (survives restarts on purpose). */
export const loginThrottle = sqliteTable('login_throttle', {
  ip: text('ip').primaryKey(),
  failures: integer('failures').notNull(),
  windowStartedAt: integer('window_started_at', { mode: 'timestamp_ms' }).notNull(),
  lockedUntil: integer('locked_until', { mode: 'timestamp_ms' }),
  lockLevel: integer('lock_level').notNull(),
  lastFailureAt: integer('last_failure_at', { mode: 'timestamp_ms' }).notNull(),
});
