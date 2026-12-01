import { describe, expect, it } from 'vitest';
import {
  BASE_LOCK_MS,
  FAILURE_WINDOW_MS,
  LOCK_LEVEL_RESET_MS,
  MAX_LOCK_MS,
  formatWait,
  lockRemainingMs,
  registerFailure,
  type ThrottleState,
} from './throttle';

const MINUTE = 60_000;

/** Applies `count` failures one second apart and returns the final result. */
function fail(count: number, start: number, initial: ThrottleState | null = null) {
  let state = initial;
  let result = registerFailure(state, start);
  state = result.state;
  for (let i = 1; i < count; i += 1) {
    result = registerFailure(state, start + i * 1000);
    state = result.state;
  }
  return result;
}

describe('registerFailure', () => {
  it('counts down the attempts left and locks on the 5th failure', () => {
    let state: ThrottleState | null = null;
    const left: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const result = registerFailure(state, i * 1000);
      expect(result.locked).toBe(false);
      left.push(result.attemptsLeft);
      state = result.state;
    }
    expect(left).toEqual([4, 3, 2, 1]);

    const fifth = registerFailure(state, 5000);
    expect(fifth.locked).toBe(true);
    expect(fifth.lockDurationMs).toBe(BASE_LOCK_MS);
    expect(lockRemainingMs(fifth.state, 5000)).toBe(BASE_LOCK_MS);
  });

  it('forgets failures older than the 15-minute window', () => {
    const first = fail(4, 0);
    const later = registerFailure(first.state, FAILURE_WINDOW_MS + 10_000);
    expect(later.locked).toBe(false);
    expect(later.attemptsLeft).toBe(4);
  });

  it('doubles each consecutive lock up to 24 hours', () => {
    let now = 0;
    let state: ThrottleState | null = null;
    const durations: number[] = [];
    for (let lock = 0; lock < 9; lock += 1) {
      const result = fail(5, now, state);
      durations.push(result.lockDurationMs);
      state = result.state;
      now = (state.lockedUntil ?? now) + MINUTE; // retry right after the lock expires
    }
    expect(durations.slice(0, 4)).toEqual([
      BASE_LOCK_MS,
      BASE_LOCK_MS * 2,
      BASE_LOCK_MS * 4,
      BASE_LOCK_MS * 8,
    ]);
    expect(Math.max(...durations)).toBe(MAX_LOCK_MS);
    expect(durations.at(-1)).toBe(MAX_LOCK_MS);
  });

  it('restarts the escalation after 24 hours without failures', () => {
    const firstLock = fail(5, 0);
    const secondLock = fail(5, firstLock.state.lockedUntil ?? 0, firstLock.state);
    expect(secondLock.lockDurationMs).toBe(BASE_LOCK_MS * 2);

    // 24 h of quiet after the end of the lock.
    const muchLater = (secondLock.state.lockedUntil ?? 0) + LOCK_LEVEL_RESET_MS + MINUTE;
    const thirdLock = fail(5, muchLater, secondLock.state);
    expect(thirdLock.lockDurationMs).toBe(BASE_LOCK_MS);
  });

  it('reports no lock once it has expired', () => {
    const locked = fail(5, 0);
    const until = locked.state.lockedUntil ?? 0;
    expect(lockRemainingMs(locked.state, until - 1)).toBe(1);
    expect(lockRemainingMs(locked.state, until)).toBe(0);
    expect(lockRemainingMs(null, 0)).toBe(0);
  });
});

describe('formatWait', () => {
  it.each([
    [1, '1 minuto'],
    [15 * MINUTE, '15 minuti'],
    [60 * MINUTE, '1 ora'],
    [150 * MINUTE, '2 ore e 30 minuti'],
    [61 * MINUTE, '1 ora e 1 minuto'],
  ])('%d ms → %s', (ms, expected) => {
    expect(formatWait(ms)).toBe(expected);
  });
});
