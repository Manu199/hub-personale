import { AppError } from '../../lib/errors';

/** Consecutive failures that open the circuit. */
export const FAILURE_THRESHOLD = 3;
/** How long an open circuit refuses calls before letting one through again. */
export const OPEN_DURATION_MS = 30_000;

/**
 * Circuit breaker for Nextcloud. Closed: calls go through. After FAILURE_THRESHOLD failures in a
 * row it opens: calls fail immediately ("Nextcloud non raggiungibile") instead of waiting for a
 * timeout each time. After OPEN_DURATION_MS one call is let through (half-open): success closes
 * the circuit, failure opens it again. A periodic health check does the same in the background.
 */
export class CircuitBreaker {
  private failures = 0;
  private openUntil = 0;
  private lastError: string | null = null;
  private lastCheckedAt: number | null = null;

  constructor(private readonly now: () => number) {}

  get isOpen(): boolean {
    return this.failures >= FAILURE_THRESHOLD;
  }

  /** Throws NEXTCLOUD_OFFLINE while the circuit is open and not yet due for a retry. */
  assertAvailable(): void {
    if (this.isOpen && this.now() < this.openUntil) {
      throw new AppError(
        503,
        'NEXTCLOUD_OFFLINE',
        'Nextcloud non è raggiungibile. Il resto del sito funziona: riprova tra poco.',
      );
    }
  }

  recordSuccess(): void {
    this.failures = 0;
    this.lastError = null;
    this.lastCheckedAt = this.now();
  }

  recordFailure(message: string): void {
    this.failures += 1;
    this.lastError = message;
    this.lastCheckedAt = this.now();
    if (this.isOpen) this.openUntil = this.now() + OPEN_DURATION_MS;
  }

  status(): { online: boolean; error: string | null; checkedAt: number | null } {
    return {
      online: !this.isOpen,
      error: this.isOpen ? this.lastError : null,
      checkedAt: this.lastCheckedAt,
    };
  }
}
