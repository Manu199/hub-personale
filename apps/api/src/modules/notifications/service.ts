import type { FastifyBaseLogger } from 'fastify';
import { generateRequestDetails, generateVAPIDKeys } from 'web-push';
import { z } from 'zod';
import {
  describeUserAgent,
  type NotificationSettings,
  type NotificationTestResult,
  type PushDevice,
  type PushPayload,
  type PushSubscriptionInput,
  type notificationSettingsUpdateSchema,
} from '@qg/shared';
import type { AppConfig } from '../../config/env';
import type { DatabaseHandle } from '../../db/client';
import { seal, unseal } from '../../lib/crypto';
import { AppError } from '../../lib/errors';
import { getSetting, setSetting } from '../settings/repo';

type SettingsUpdate = z.output<typeof notificationSettingsUpdateSchema>;

const VAPID_KEY = 'notifications.vapid';
const NTFY_KEY = 'notifications.ntfy';
const ALERTS_KEY = 'notifications.alerts';
const VAPID_SEAL_CONTEXT = 'qg:vapid-private-key:v1';
const NTFY_SEAL_CONTEXT = 'qg:ntfy-token:v1';

const vapidSchema = z.object({ publicKey: z.string(), privateKeySealed: z.string() });
const ntfySchema = z.object({
  enabled: z.boolean(),
  serverUrl: z.string(),
  topic: z.string(),
  tokenSealed: z.string().nullable(),
});
const alertsSchema = z.object({ newDevice: z.boolean(), bruteForce: z.boolean() });
type NtfySettings = z.infer<typeof ntfySchema>;

const NTFY_DEFAULT: NtfySettings = { enabled: false, serverUrl: '', topic: '', tokenSealed: null };
const ALERTS_DEFAULT = { newDevice: true, bruteForce: true };

/** Push messages wait this long for an offline device (reminders lose their point after). */
const PUSH_TTL_SECONDS = 6 * 60 * 60;
const SEND_TIMEOUT_MS = 10_000;
/** A subscription failing this many times in a row (without a "gone" answer) is dropped. */
const PUSH_MAX_FAILURES = 10;

export interface Notification extends PushPayload {
  /** ntfy priority 1-5; alerts use 4 ("high"). */
  priority?: number;
}

export interface DeliveryReport {
  push: { sent: number; failed: number };
  ntfy: 'sent' | 'failed' | 'disabled';
  error: string | null;
}

interface SubscriptionRow {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string;
  created_at: number;
  last_ok_at: number | null;
  fail_count: number;
}

/**
 * Sends notifications to every channel the user enabled: Web Push (one message per subscribed
 * browser) and ntfy. Secrets (VAPID private key, ntfy token) are stored sealed with
 * QG_SECRET_KEY. `fetch` is injectable so tests never touch the network.
 */
export class NotificationService {
  constructor(
    private readonly deps: {
      database: DatabaseHandle;
      config: AppConfig;
      log: FastifyBaseLogger;
      now: () => number;
      fetch: typeof fetch;
    },
  ) {}

  private get sqlite() {
    return this.deps.database.sqlite;
  }

  private get db() {
    return this.deps.database.db;
  }

  // --- VAPID --------------------------------------------------------------------------------

  /** The VAPID key pair, generated on first use and kept for good (subscriptions depend on it). */
  private vapidKeys(): { publicKey: string; privateKey: string } {
    const stored = getSetting(this.db, VAPID_KEY, vapidSchema.nullable(), null);
    if (stored) {
      return {
        publicKey: stored.publicKey,
        privateKey: unseal(stored.privateKeySealed, this.deps.config.secretKey, VAPID_SEAL_CONTEXT),
      };
    }
    const keys = generateVAPIDKeys();
    setSetting(
      this.db,
      VAPID_KEY,
      {
        publicKey: keys.publicKey,
        privateKeySealed: seal(keys.privateKey, this.deps.config.secretKey, VAPID_SEAL_CONTEXT),
      },
      new Date(this.deps.now()),
    );
    return keys;
  }

  publicKey(): string {
    return this.vapidKeys().publicKey;
  }

  // --- Subscriptions ------------------------------------------------------------------------

  subscribe(input: PushSubscriptionInput, userAgent: string): void {
    this.sqlite
      .prepare(
        `INSERT INTO push_subscriptions (endpoint, p256dh, auth, user_agent, created_at, fail_count)
         VALUES (@endpoint, @p256dh, @auth, @userAgent, @now, 0)
         ON CONFLICT (endpoint) DO UPDATE SET p256dh = @p256dh, auth = @auth, user_agent = @userAgent, fail_count = 0`,
      )
      .run({
        endpoint: input.endpoint,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        userAgent: userAgent.slice(0, 512),
        now: this.deps.now(),
      });
  }

  unsubscribe(endpoint: string): void {
    this.sqlite.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(endpoint);
  }

  removeDevice(id: number): void {
    const result = this.sqlite.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(id);
    if (result.changes === 0) throw new AppError(404, 'NOT_FOUND', 'Dispositivo non trovato.');
  }

  devices(currentEndpoint: string | undefined): PushDevice[] {
    const rows = this.sqlite
      .prepare('SELECT * FROM push_subscriptions ORDER BY created_at')
      .all() as SubscriptionRow[];
    return rows.map((row) => ({
      id: row.id,
      device: describeUserAgent(row.user_agent),
      service: new URL(row.endpoint).hostname,
      createdAt: new Date(row.created_at).toISOString(),
      lastOkAt: row.last_ok_at === null ? null : new Date(row.last_ok_at).toISOString(),
      failCount: row.fail_count,
      current: row.endpoint === currentEndpoint,
    }));
  }

  // --- Settings -----------------------------------------------------------------------------

  settings(): NotificationSettings {
    const ntfy = getSetting(this.db, NTFY_KEY, ntfySchema, NTFY_DEFAULT);
    const count = this.sqlite.prepare('SELECT count(*) AS n FROM push_subscriptions').get() as {
      n: number;
    };
    return {
      ntfy: {
        enabled: ntfy.enabled,
        serverUrl: ntfy.serverUrl,
        topic: ntfy.topic,
        hasToken: ntfy.tokenSealed !== null,
      },
      alerts: this.alerts(),
      pushDevices: count.n,
    };
  }

  alerts(): { newDevice: boolean; bruteForce: boolean } {
    return getSetting(this.db, ALERTS_KEY, alertsSchema, ALERTS_DEFAULT);
  }

  updateSettings(update: SettingsUpdate): NotificationSettings {
    const current = getSetting(this.db, NTFY_KEY, ntfySchema, NTFY_DEFAULT);
    const token = update.ntfy.token;
    const tokenSealed =
      token === undefined
        ? current.tokenSealed
        : token === null
          ? null
          : seal(token, this.deps.config.secretKey, NTFY_SEAL_CONTEXT);
    const now = new Date(this.deps.now());
    setSetting(
      this.db,
      NTFY_KEY,
      {
        enabled: update.ntfy.enabled,
        serverUrl: update.ntfy.serverUrl,
        topic: update.ntfy.topic,
        tokenSealed,
      },
      now,
    );
    setSetting(this.db, ALERTS_KEY, update.alerts, now);
    return this.settings();
  }

  // --- Sending ------------------------------------------------------------------------------

  /** Sends to every channel; never throws (failures are reported and logged). */
  async send(notification: Notification): Promise<DeliveryReport> {
    const [push, ntfy] = await Promise.all([
      this.sendPush(notification),
      this.sendNtfy(notification),
    ]);
    return {
      push: { sent: push.sent, failed: push.failed },
      ntfy: ntfy.outcome,
      error: ntfy.error ?? push.error,
    };
  }

  /** True when at least one channel can deliver something. */
  hasChannels(): boolean {
    const count = this.sqlite.prepare('SELECT count(*) AS n FROM push_subscriptions').get() as {
      n: number;
    };
    return count.n > 0 || getSetting(this.db, NTFY_KEY, ntfySchema, NTFY_DEFAULT).enabled;
  }

  async test(): Promise<NotificationTestResult> {
    return this.send({
      title: 'Notifica di prova',
      body: 'Se leggi questo messaggio, le notifiche di QG funzionano.',
      url: '/impostazioni/notifiche',
      tag: 'qg-test',
    });
  }

  private async sendPush(
    notification: Notification,
  ): Promise<{ sent: number; failed: number; error: string | null }> {
    const rows = this.sqlite.prepare('SELECT * FROM push_subscriptions').all() as SubscriptionRow[];
    if (rows.length === 0) return { sent: 0, failed: 0, error: null };
    const vapid = this.vapidKeys();
    const payload: PushPayload = {
      title: notification.title,
      body: notification.body,
      url: notification.url,
      tag: notification.tag,
    };
    let sent = 0;
    let failed = 0;
    let lastError: string | null = null;
    await Promise.all(
      rows.map(async (row) => {
        try {
          const details = generateRequestDetails(
            { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
            JSON.stringify(payload),
            {
              vapidDetails: { subject: this.deps.config.vapidSubject, ...vapid },
              TTL: PUSH_TTL_SECONDS,
              urgency: 'high',
            },
          );
          const headers = Object.fromEntries(
            Object.entries(details.headers)
              .filter(([name]) => name.toLowerCase() !== 'content-length')
              .map(([name, value]) => [name, String(value)]),
          );
          const response = await this.deps.fetch(details.endpoint, {
            method: 'POST',
            headers,
            ...(details.body ? { body: new Uint8Array(details.body) } : {}),
            signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
          });
          if (response.ok) {
            sent += 1;
            this.sqlite
              .prepare('UPDATE push_subscriptions SET last_ok_at = ?, fail_count = 0 WHERE id = ?')
              .run(this.deps.now(), row.id);
            return;
          }
          failed += 1;
          // 404/410: the browser unsubscribed or the subscription expired. Forget it.
          if (response.status === 404 || response.status === 410) {
            this.sqlite.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(row.id);
            this.deps.log.info(
              { service: new URL(row.endpoint).hostname },
              'push subscription gone: removed',
            );
            return;
          }
          lastError = `Il servizio push ha risposto ${String(response.status)}.`;
          // Busy or broken for now (429, 5xx): not a reason to give up on this device.
          if (response.status < 500 && response.status !== 429) this.recordPushFailure(row);
          this.deps.log.warn(
            { status: response.status, service: new URL(row.endpoint).hostname },
            'push failed',
          );
        } catch (error) {
          failed += 1;
          // Our own connection may be down: the subscription is still good.
          lastError = 'Servizio push non raggiungibile.';
          this.deps.log.warn(
            { err: error, service: new URL(row.endpoint).hostname },
            'push failed',
          );
        }
      }),
    );
    return { sent, failed, error: lastError };
  }

  private recordPushFailure(row: SubscriptionRow): void {
    if (row.fail_count + 1 >= PUSH_MAX_FAILURES) {
      this.sqlite.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(row.id);
      return;
    }
    this.sqlite
      .prepare('UPDATE push_subscriptions SET fail_count = fail_count + 1 WHERE id = ?')
      .run(row.id);
  }

  private async sendNtfy(
    notification: Notification,
  ): Promise<{ outcome: 'sent' | 'failed' | 'disabled'; error: string | null }> {
    const settings = getSetting(this.db, NTFY_KEY, ntfySchema, NTFY_DEFAULT);
    if (!settings.enabled || settings.serverUrl === '' || settings.topic === '') {
      return { outcome: 'disabled', error: null };
    }
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (settings.tokenSealed) {
      headers.Authorization = `Bearer ${unseal(settings.tokenSealed, this.deps.config.secretKey, NTFY_SEAL_CONTEXT)}`;
    }
    try {
      // JSON publishing (POST to the server root) keeps accents and emoji intact in the title.
      const response = await this.deps.fetch(settings.serverUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          topic: settings.topic,
          title: notification.title,
          message: notification.body,
          click: `${this.deps.config.publicOrigin}${notification.url}`,
          priority: notification.priority ?? 3,
          tags: ['bell'],
        }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      if (response.ok) return { outcome: 'sent', error: null };
      this.deps.log.warn({ status: response.status }, 'ntfy failed');
      return {
        outcome: 'failed',
        error:
          response.status === 401 || response.status === 403
            ? 'ntfy ha rifiutato l’accesso: controlla il token.'
            : `ntfy ha risposto ${String(response.status)}.`,
      };
    } catch (error) {
      this.deps.log.warn({ err: error }, 'ntfy unreachable');
      return { outcome: 'failed', error: 'Server ntfy non raggiungibile.' };
    }
  }
}
