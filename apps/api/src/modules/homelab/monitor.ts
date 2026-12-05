import type { FastifyBaseLogger } from 'fastify';
import type { z } from 'zod';
import {
  SERVICE_HISTORY_BUCKETS,
  SERVICE_HISTORY_HOURS,
  serviceKindOf,
  type Service,
  type serviceInputSchema,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { AppError } from '../../lib/errors';
import type { NotificationService } from '../notifications/service';
import type { ServiceChecker } from './checker';

type ServiceInputData = z.output<typeof serviceInputSchema>;

interface ServiceRow {
  id: number;
  name: string;
  url: string;
  open_url: string | null;
  skip_tls_verify: number;
  notify: number;
  sort_order: number;
  status: 'up' | 'down' | 'unknown';
  failures: number;
  latency_ms: number | null;
  last_error: string | null;
  last_checked_at: number | null;
  last_change_at: number | null;
}

function nullIfEmpty(value: string): string | null {
  return value === '' ? null : value;
}

/** A service is declared down after this many failed checks in a row (one minute apart). */
export const FAILURES_BEFORE_DOWN = 2;
const MAX_SERVICES = 50;
/** Checks running at the same time. */
const CONCURRENCY = 8;
const HOUR_MS = 3_600_000;

export interface ServiceMonitorDeps {
  database: DatabaseHandle;
  checker: ServiceChecker;
  notifications: NotificationService;
  log: FastifyBaseLogger;
  now: () => number;
}

/** Checks the homelab services every minute and notifies when one goes down or comes back. */
export class ServiceMonitor {
  private running: Promise<void> | null = null;

  constructor(private readonly deps: ServiceMonitorDeps) {}

  private get sqlite() {
    return this.deps.database.sqlite;
  }

  private row(id: number): ServiceRow {
    const row = this.sqlite.prepare('SELECT * FROM services WHERE id = ?').get(id) as
      ServiceRow | undefined;
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Servizio non trovato.');
    return row;
  }

  private rows(): ServiceRow[] {
    return this.sqlite
      .prepare('SELECT * FROM services ORDER BY sort_order, id')
      .all() as ServiceRow[];
  }

  private toServices(rows: ServiceRow[]): Service[] {
    const now = this.deps.now();
    const since = now - SERVICE_HISTORY_HOURS * HOUR_MS;
    const bucketMs = (SERVICE_HISTORY_HOURS * HOUR_MS) / SERVICE_HISTORY_BUCKETS;
    const checks = this.sqlite
      .prepare('SELECT service_id, checked_at, ok FROM service_checks WHERE checked_at > ?')
      .all(since) as { service_id: number; checked_at: number; ok: number }[];
    const stats = new Map<
      number,
      { ok: number; total: number; buckets: { ok: number; total: number }[] }
    >();
    for (const check of checks) {
      let entry = stats.get(check.service_id);
      if (!entry) {
        entry = {
          ok: 0,
          total: 0,
          buckets: Array.from({ length: SERVICE_HISTORY_BUCKETS }, () => ({ ok: 0, total: 0 })),
        };
        stats.set(check.service_id, entry);
      }
      entry.total += 1;
      entry.ok += check.ok;
      const index = Math.min(
        SERVICE_HISTORY_BUCKETS - 1,
        Math.floor((check.checked_at - since) / bucketMs),
      );
      const bucket = entry.buckets[index];
      if (bucket) {
        bucket.total += 1;
        bucket.ok += check.ok;
      }
    }
    return rows.map((row) => {
      const entry = stats.get(row.id);
      return {
        id: row.id,
        name: row.name,
        url: row.url,
        openUrl: row.open_url,
        kind: serviceKindOf(row.url),
        skipTlsVerify: row.skip_tls_verify === 1,
        notify: row.notify === 1,
        sortOrder: row.sort_order,
        status: row.status,
        latencyMs: row.latency_ms,
        lastError: row.last_error,
        lastCheckedAt:
          row.last_checked_at === null ? null : new Date(row.last_checked_at).toISOString(),
        lastChangeAt:
          row.last_change_at === null ? null : new Date(row.last_change_at).toISOString(),
        uptime24h:
          entry && entry.total > 0 ? Math.round((entry.ok / entry.total) * 1000) / 10 : null,
        history: entry
          ? entry.buckets.map((bucket) => (bucket.total === 0 ? null : bucket.ok / bucket.total))
          : Array.from({ length: SERVICE_HISTORY_BUCKETS }, () => null),
      };
    });
  }

  list(): Service[] {
    return this.toServices(this.rows());
  }

  get(id: number): Service {
    const [service] = this.toServices([this.row(id)]);
    if (!service) throw new AppError(404, 'NOT_FOUND', 'Servizio non trovato.');
    return service;
  }

  /** Home widget. */
  summary(): {
    total: number;
    up: number;
    down: string[];
    links: { id: number; name: string; url: string; status: Service['status'] }[];
  } {
    const rows = this.rows();
    return {
      total: rows.length,
      up: rows.filter((row) => row.status === 'up').length,
      down: rows.filter((row) => row.status === 'down').map((row) => row.name),
      links: rows.flatMap((row) =>
        row.open_url === null
          ? []
          : [{ id: row.id, name: row.name, url: row.open_url, status: row.status }],
      ),
    };
  }

  async create(input: ServiceInputData): Promise<Service> {
    const count = this.sqlite.prepare('SELECT COUNT(*) AS n FROM services').get() as { n: number };
    if (count.n >= MAX_SERVICES) {
      throw new AppError(400, 'BAD_REQUEST', `Al massimo ${String(MAX_SERVICES)} servizi.`);
    }
    const now = this.deps.now();
    const order = this.sqlite
      .prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM services')
      .get() as { next: number };
    const result = this.sqlite
      .prepare(
        `INSERT INTO services (name, url, open_url, skip_tls_verify, notify, sort_order, status,
           failures, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'unknown', 0, ?, ?)`,
      )
      .run(
        input.name,
        input.url,
        nullIfEmpty(input.openUrl),
        input.skipTlsVerify ? 1 : 0,
        input.notify ? 1 : 0,
        order.next,
        now,
        now,
      );
    const id = Number(result.lastInsertRowid);
    // First check right away, so the card does not stay grey for a minute.
    await this.checkOne(this.row(id));
    return this.get(id);
  }

  async update(id: number, input: ServiceInputData): Promise<Service> {
    const row = this.row(id);
    const target = row.url !== input.url || (row.skip_tls_verify === 1) !== input.skipTlsVerify;
    this.sqlite
      .prepare(
        `UPDATE services SET name = ?, url = ?, open_url = ?, skip_tls_verify = ?, notify = ?,
           updated_at = ?
           ${target ? ", status = 'unknown', failures = 0, last_error = NULL, latency_ms = NULL" : ''}
         WHERE id = ?`,
      )
      .run(
        input.name,
        input.url,
        nullIfEmpty(input.openUrl),
        input.skipTlsVerify ? 1 : 0,
        input.notify ? 1 : 0,
        this.deps.now(),
        id,
      );
    if (target) {
      // The old history belongs to another address.
      this.sqlite.prepare('DELETE FROM service_checks WHERE service_id = ?').run(id);
      await this.checkOne(this.row(id));
    }
    return this.get(id);
  }

  delete(id: number): void {
    const result = this.sqlite.prepare('DELETE FROM services WHERE id = ?').run(id);
    if (result.changes === 0) throw new AppError(404, 'NOT_FOUND', 'Servizio non trovato.');
  }

  reorder(ids: readonly number[]): Service[] {
    const existing = new Set(this.rows().map((row) => row.id));
    if (ids.length !== existing.size || ids.some((id) => !existing.has(id))) {
      throw new AppError(400, 'BAD_REQUEST', 'L’ordine deve contenere tutti i servizi.');
    }
    const update = this.sqlite.prepare('UPDATE services SET sort_order = ? WHERE id = ?');
    this.sqlite.transaction(() => {
      ids.forEach((id, index) => update.run(index, id));
    })();
    return this.list();
  }

  async checkNow(id: number): Promise<Service> {
    await this.checkOne(this.row(id));
    return this.get(id);
  }

  /** Every minute. Overlapping runs are skipped (a slow service cannot pile them up). */
  async checkAll(): Promise<void> {
    if (this.running) return this.running;
    const rows = this.rows();
    this.running = (async () => {
      for (let start = 0; start < rows.length; start += CONCURRENCY) {
        await Promise.all(rows.slice(start, start + CONCURRENCY).map((row) => this.checkOne(row)));
      }
    })().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async checkOne(row: ServiceRow): Promise<void> {
    const result = await this.deps.checker({
      url: row.url,
      skipTlsVerify: row.skip_tls_verify === 1,
    });
    const now = this.deps.now();
    // The service may have been deleted or edited while the check was running.
    const current = this.sqlite.prepare('SELECT * FROM services WHERE id = ?').get(row.id) as
      ServiceRow | undefined;
    if (current?.url !== row.url) return;

    const failures = result.ok ? 0 : current.failures + 1;
    let status = current.status;
    if (result.ok) status = 'up';
    else if (failures >= FAILURES_BEFORE_DOWN) status = 'down';
    const changed = status !== current.status && status !== 'unknown';

    this.sqlite.transaction(() => {
      this.sqlite
        .prepare(
          `UPDATE services SET status = ?, failures = ?, latency_ms = ?, last_error = ?,
             last_checked_at = ?, last_change_at = ? WHERE id = ?`,
        )
        .run(
          status,
          failures,
          result.latencyMs,
          result.ok ? null : result.error,
          now,
          changed ? now : current.last_change_at,
          row.id,
        );
      this.sqlite
        .prepare(
          'INSERT INTO service_checks (service_id, checked_at, ok, latency_ms) VALUES (?, ?, ?, ?)',
        )
        .run(row.id, now, result.ok ? 1 : 0, result.latencyMs);
    })();

    // "Back online" only after a real outage, not after the first check of a new service.
    const notify =
      current.notify === 1 && changed && (status === 'down' || current.status === 'down');
    if (notify) {
      void this.deps.notifications
        .send({
          title:
            status === 'down' ? `${current.name} non risponde` : `${current.name} è tornato online`,
          body:
            status === 'down'
              ? `${result.error ?? 'Nessuna risposta'} (${current.url}).`
              : `Risponde di nuovo${result.latencyMs === null ? '' : ` in ${String(result.latencyMs)} ms`}.`,
          url: '/homelab',
          tag: `service-${String(row.id)}`,
          priority: status === 'down' ? 4 : 3,
        })
        .catch((error: unknown) => {
          this.deps.log.error({ err: error }, 'service notification failed');
        });
    }
  }

  /** Keeps one day of checks (plus a margin). */
  cleanup(): void {
    this.sqlite
      .prepare('DELETE FROM service_checks WHERE checked_at < ?')
      .run(this.deps.now() - (SERVICE_HISTORY_HOURS + 1) * HOUR_MS);
  }
}
