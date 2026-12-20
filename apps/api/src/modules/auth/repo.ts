import { and, desc, eq, gte, inArray, isNull, lt, ne, sql } from 'drizzle-orm';
import type { LoginOutcome } from '@qg/shared';
import type { DrizzleDb } from '../../db/client';
import { authState, loginLogs, loginThrottle, recoveryCodes, sessions } from '../../db/schema';
import type { ThrottleState } from './throttle';

/** Data access for the auth module. Plain functions over Drizzle, no business rules. */

export type AuthStateRow = typeof authState.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;

export function getAuthState(db: DrizzleDb): AuthStateRow {
  const row = db.select().from(authState).where(eq(authState.id, 1)).get();
  if (!row) throw new Error('auth_state row missing: migrations not applied?');
  return row;
}

export function updateAuthState(db: DrizzleDb, values: Partial<Omit<AuthStateRow, 'id'>>): void {
  db.update(authState).set(values).where(eq(authState.id, 1)).run();
}

// --- Sessions -------------------------------------------------------------------------------

export function insertSession(db: DrizzleDb, row: SessionRow): void {
  db.insert(sessions).values(row).run();
}

export function findSession(db: DrizzleDb, id: string): SessionRow | undefined {
  return db.select().from(sessions).where(eq(sessions.id, id)).get();
}

export function touchSession(
  db: DrizzleDb,
  id: string,
  values: { lastSeenAt: Date; expiresAt: Date; ip: string; userAgent: string },
): void {
  db.update(sessions).set(values).where(eq(sessions.id, id)).run();
}

export function listActiveSessions(db: DrizzleDb, now: Date): SessionRow[] {
  return db
    .select()
    .from(sessions)
    .where(gte(sessions.expiresAt, now))
    .orderBy(desc(sessions.lastSeenAt))
    .all();
}

export function deleteSession(db: DrizzleDb, id: string): boolean {
  return db.delete(sessions).where(eq(sessions.id, id)).run().changes > 0;
}

/** Deletes every session, or every session except `keepId`. Returns how many were removed. */
export function deleteSessions(db: DrizzleDb, keepId?: string): number {
  const where = keepId === undefined ? undefined : ne(sessions.id, keepId);
  return db.delete(sessions).where(where).run().changes;
}

export function deleteExpiredSessions(db: DrizzleDb, now: Date): number {
  return db.delete(sessions).where(lt(sessions.expiresAt, now)).run().changes;
}

// --- Recovery codes -------------------------------------------------------------------------

export function replaceRecoveryCodes(db: DrizzleDb, codeHashes: string[], now: Date): void {
  db.transaction((tx) => {
    tx.delete(recoveryCodes).run();
    if (codeHashes.length > 0) {
      tx.insert(recoveryCodes)
        .values(codeHashes.map((codeHash) => ({ codeHash, createdAt: now })))
        .run();
    }
  });
}

/** Marks an unused code as used. Returns false if it does not exist or was already used. */
export function consumeRecoveryCode(db: DrizzleDb, codeHash: string, now: Date): boolean {
  return (
    db
      .update(recoveryCodes)
      .set({ usedAt: now })
      .where(and(eq(recoveryCodes.codeHash, codeHash), isNull(recoveryCodes.usedAt)))
      .run().changes > 0
  );
}

export function countUnusedRecoveryCodes(db: DrizzleDb): number {
  const row = db
    .select({ n: sql<number>`count(*)` })
    .from(recoveryCodes)
    .where(isNull(recoveryCodes.usedAt))
    .get();
  return row?.n ?? 0;
}

// --- Throttle -------------------------------------------------------------------------------

export function getThrottle(db: DrizzleDb, ip: string): ThrottleState | null {
  const row = db.select().from(loginThrottle).where(eq(loginThrottle.ip, ip)).get();
  if (!row) return null;
  return {
    failures: row.failures,
    windowStartedAt: row.windowStartedAt.getTime(),
    lockedUntil: row.lockedUntil?.getTime() ?? null,
    lockLevel: row.lockLevel,
    lastFailureAt: row.lastFailureAt.getTime(),
  };
}

export function saveThrottle(db: DrizzleDb, ip: string, state: ThrottleState): void {
  const values = {
    failures: state.failures,
    windowStartedAt: new Date(state.windowStartedAt),
    lockedUntil: state.lockedUntil === null ? null : new Date(state.lockedUntil),
    lockLevel: state.lockLevel,
    lastFailureAt: new Date(state.lastFailureAt),
  };
  db.insert(loginThrottle)
    .values({ ip, ...values })
    .onConflictDoUpdate({ target: loginThrottle.ip, set: values })
    .run();
}

export function clearThrottle(db: DrizzleDb, ip: string): void {
  db.delete(loginThrottle).where(eq(loginThrottle.ip, ip)).run();
}

/** Throttle rows untouched for longer than `olderThan` carry no information any more. */
export function deleteStaleThrottles(db: DrizzleDb, olderThan: Date): number {
  return db
    .delete(loginThrottle)
    .where(
      and(
        lt(loginThrottle.lastFailureAt, olderThan),
        sql`coalesce(${loginThrottle.lockedUntil}, 0) < ${olderThan.getTime()}`,
      ),
    )
    .run().changes;
}

// --- Login log ------------------------------------------------------------------------------

export const FAILED_OUTCOMES = [
  'bad_password',
  'bad_totp',
  'bad_recovery_code',
  'bad_setup_code',
  'locked',
] as const;

export function insertLoginLog(
  db: DrizzleDb,
  entry: { at: Date; ip: string; userAgent: string; outcome: LoginOutcome },
): void {
  db.insert(loginLogs).values(entry).run();
}

export function countFailuresSince(db: DrizzleDb, since: Date): number {
  const row = db
    .select({ n: sql<number>`count(*)` })
    .from(loginLogs)
    .where(and(gte(loginLogs.at, since), inArray(loginLogs.outcome, [...FAILED_OUTCOMES])))
    .get();
  return row?.n ?? 0;
}

export function pageLoginLogs(
  db: DrizzleDb,
  options: { before?: number | undefined; limit: number; outcome: 'all' | 'success' | 'failure' },
) {
  const conditions = [
    options.before === undefined ? undefined : lt(loginLogs.id, options.before),
    options.outcome === 'success' ? eq(loginLogs.outcome, 'success') : undefined,
    options.outcome === 'failure' ? inArray(loginLogs.outcome, [...FAILED_OUTCOMES]) : undefined,
  ].filter((condition) => condition !== undefined);

  return db
    .select()
    .from(loginLogs)
    .where(and(...conditions))
    .orderBy(desc(loginLogs.id))
    .limit(options.limit)
    .all();
}

export function deleteLoginLogsBefore(db: DrizzleDb, before: Date): number {
  return db.delete(loginLogs).where(lt(loginLogs.at, before)).run().changes;
}
