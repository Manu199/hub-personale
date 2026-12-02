import type { FastifyBaseLogger } from 'fastify';
import { describeUserAgent } from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { randomToken, sha256Hex } from '../../lib/crypto';
import type { NotificationService } from './service';

export interface LoginClient {
  ip: string;
  userAgent: string;
}

/** Browsers cap cookie lifetime at 400 days; the cookie is renewed at every login. */
export const DEVICE_COOKIE_MAX_AGE_S = 400 * 24 * 60 * 60;

/**
 * Security notifications: a login from a browser never seen before, and the global login
 * brake (many failed logins from many addresses). Browsers are recognised by a random,
 * long-lived cookie set at login; only its SHA-256 is stored.
 */
export class SecurityAlerts {
  constructor(
    private readonly deps: {
      database: DatabaseHandle;
      notifications: NotificationService;
      log: FastifyBaseLogger;
      now: () => number;
    },
  ) {}

  private get sqlite() {
    return this.deps.database.sqlite;
  }

  /**
   * Called after every successful login. Returns the device id to (re)store in the cookie and
   * whether this browser is new.
   */
  recognizeDevice(
    cookieValue: string | undefined,
    client: LoginClient,
  ): { deviceId: string; isNew: boolean } {
    const now = this.deps.now();
    if (cookieValue && /^[A-Za-z0-9_-]{43}$/.test(cookieValue)) {
      const result = this.sqlite
        .prepare('UPDATE known_devices SET last_seen_at = ?, user_agent = ? WHERE id_hash = ?')
        .run(now, client.userAgent.slice(0, 512), sha256Hex(cookieValue));
      if (result.changes > 0) return { deviceId: cookieValue, isNew: false };
    }
    const deviceId = randomToken(32);
    this.sqlite
      .prepare(
        'INSERT INTO known_devices (id_hash, user_agent, first_seen_at, last_seen_at) VALUES (?, ?, ?, ?)',
      )
      .run(sha256Hex(deviceId), client.userAgent.slice(0, 512), now, now);
    return { deviceId, isNew: true };
  }

  /** Fire-and-forget: a slow push service must not delay the login. */
  newDeviceLogin(client: LoginClient): void {
    if (!this.deps.notifications.alerts().newDevice) return;
    void this.deps.notifications
      .send({
        title: 'Nuovo accesso a QG',
        body: `${describeUserAgent(client.userAgent)} · IP ${client.ip}. Se non sei stato tu, cambia la password.`,
        url: '/impostazioni/dispositivi',
        tag: `login-${String(this.deps.now())}`,
        priority: 4,
      })
      .catch((error: unknown) => {
        this.deps.log.error({ err: error }, 'new device alert failed');
      });
  }

  /** Called at most once an hour by the auth service while logins are being slowed down. */
  bruteForce(failures: number): void {
    if (!this.deps.notifications.alerts().bruteForce) return;
    void this.deps.notifications
      .send({
        title: 'Troppi accessi falliti',
        body: `${String(failures)} tentativi falliti nell’ultima ora da più indirizzi: i login sono rallentati. Controlla il registro accessi.`,
        url: '/impostazioni/accessi',
        tag: 'login-brake',
        priority: 5,
      })
      .catch((error: unknown) => {
        this.deps.log.error({ err: error }, 'brute force alert failed');
      });
  }

  /** Forgets browsers not seen for over a year (their cookie has expired anyway). */
  cleanup(): number {
    return this.sqlite
      .prepare('DELETE FROM known_devices WHERE last_seen_at < ?')
      .run(this.deps.now() - DEVICE_COOKIE_MAX_AGE_S * 1000).changes;
  }
}
