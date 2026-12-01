/**
 * Progressive lockout after failed logins, per client IP.
 *
 * - 5 failures within 15 minutes → locked for 15 minutes.
 * - Every further lock doubles: 30 min, 1 h, 2 h… capped at 24 h.
 * - After 24 h without failures (counted from the end of the last lock) the escalation starts
 *   again from 15 minutes.
 * - A successful login clears everything for that IP.
 *
 * Pure functions over a plain state object: the repository persists it (so a restart does not
 * unlock an attacker) and the tests can drive the clock.
 */

export const MAX_FAILURES = 5;
export const FAILURE_WINDOW_MS = 15 * 60 * 1000;
export const BASE_LOCK_MS = 15 * 60 * 1000;
export const MAX_LOCK_MS = 24 * 60 * 60 * 1000;
export const LOCK_LEVEL_RESET_MS = 24 * 60 * 60 * 1000;

export interface ThrottleState {
  failures: number;
  windowStartedAt: number;
  lockedUntil: number | null;
  lockLevel: number;
  lastFailureAt: number;
}

/** Milliseconds left on an active lock, or 0 when the IP may try again. */
export function lockRemainingMs(state: ThrottleState | null, now: number): number {
  if (!state?.lockedUntil) return 0;
  return Math.max(0, state.lockedUntil - now);
}

export interface FailureResult {
  state: ThrottleState;
  /** True when this failure triggered a lock. */
  locked: boolean;
  /** Attempts left before the next lock (0 when just locked). */
  attemptsLeft: number;
  lockDurationMs: number;
}

export function registerFailure(previous: ThrottleState | null, now: number): FailureResult {
  const state: ThrottleState = previous
    ? { ...previous }
    : { failures: 0, windowStartedAt: now, lockedUntil: null, lockLevel: 0, lastFailureAt: now };

  // Quiet time is measured from the end of the last lock: otherwise an attacker waiting out a
  // 24 h lock would find the escalation reset to 15 minutes.
  const quietSince = Math.max(state.lastFailureAt, state.lockedUntil ?? 0);
  if (state.lockLevel > 0 && now - quietSince > LOCK_LEVEL_RESET_MS) {
    state.lockLevel = 0;
  }
  const lockExpired = state.lockedUntil !== null && now >= state.lockedUntil;
  if (lockExpired) state.lockedUntil = null;
  if (lockExpired || now - state.windowStartedAt > FAILURE_WINDOW_MS) {
    state.failures = 0;
    state.windowStartedAt = now;
  }

  state.failures += 1;
  state.lastFailureAt = now;

  if (state.failures >= MAX_FAILURES) {
    const lockDurationMs = Math.min(BASE_LOCK_MS * 2 ** state.lockLevel, MAX_LOCK_MS);
    state.lockedUntil = now + lockDurationMs;
    state.lockLevel += 1;
    state.failures = 0;
    state.windowStartedAt = now;
    return { state, locked: true, attemptsLeft: 0, lockDurationMs };
  }
  return { state, locked: false, attemptsLeft: MAX_FAILURES - state.failures, lockDurationMs: 0 };
}

/** "15 minuti", "1 ora", "2 ore e 30 minuti": for lockout messages. */
export function formatWait(ms: number): string {
  const totalMinutes = Math.max(1, Math.ceil(ms / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const h = hours === 1 ? '1 ora' : `${hours} ore`;
  const m = minutes === 1 ? '1 minuto' : `${minutes} minuti`;
  if (hours === 0) return m;
  return minutes === 0 ? h : `${h} e ${m}`;
}
