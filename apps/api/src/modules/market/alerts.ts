import Big from 'big.js';
import type { FastifyBaseLogger } from 'fastify';
import type { z } from 'zod';
import type { AlertKind, PriceAlert, Quote, alertInputSchema } from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { AppError } from '../../lib/errors';
import type { NotificationService } from '../notifications/service';
import type { MarketService } from './service';

type AlertInputData = z.output<typeof alertInputSchema>;

interface AlertRow {
  id: number;
  symbol: string;
  kind: AlertKind;
  threshold: string;
  rearm: number;
  active: number;
  armed: number;
  last_triggered_at: number | null;
  created_at: number;
}

const priceFormat = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 4 });
const percentFormat = new Intl.NumberFormat('it-IT', {
  maximumFractionDigits: 2,
  signDisplay: 'always',
});

/** Whether the alert's condition holds for this quote (decimal comparison). */
export function conditionMet(kind: AlertKind, threshold: string, quote: Quote): boolean {
  if (kind === 'change') {
    return (
      quote.changePercent !== null && new Big(Math.abs(quote.changePercent)).gte(new Big(threshold))
    );
  }
  if (quote.price === null) return false;
  const price = new Big(quote.price);
  return kind === 'above' ? price.gte(new Big(threshold)) : price.lte(new Big(threshold));
}

/**
 * Price alerts, checked on every price update. An alert fires once when its condition becomes
 * true; a re-arming alert can fire again only after the condition has been false in between.
 * Stale prices (provider down) never trigger anything.
 */
export class AlertService {
  constructor(
    private readonly deps: {
      database: DatabaseHandle;
      market: MarketService;
      notifications: NotificationService;
      log: FastifyBaseLogger;
      now: () => number;
    },
  ) {
    deps.market.events.on('quotes', (quotes: Quote[]) => {
      for (const quote of quotes) this.evaluate(quote);
    });
  }

  private get sqlite() {
    return this.deps.database.sqlite;
  }

  private toAlert(row: AlertRow): PriceAlert {
    return {
      id: row.id,
      symbol: row.symbol,
      kind: row.kind,
      threshold: row.threshold,
      rearm: row.rearm === 1,
      active: row.active === 1,
      lastTriggeredAt:
        row.last_triggered_at === null ? null : new Date(row.last_triggered_at).toISOString(),
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  list(symbol?: string): PriceAlert[] {
    const rows = (
      symbol === undefined
        ? this.sqlite.prepare('SELECT * FROM price_alerts ORDER BY active DESC, symbol, id').all()
        : this.sqlite
            .prepare('SELECT * FROM price_alerts WHERE symbol = ? ORDER BY active DESC, id')
            .all(symbol)
    ) as AlertRow[];
    return rows.map((row) => this.toAlert(row));
  }

  async create(input: AlertInputData): Promise<PriceAlert> {
    if (!this.deps.market.quote(input.symbol)) await this.deps.market.describe(input.symbol);
    const result = this.sqlite
      .prepare(
        `INSERT INTO price_alerts (symbol, kind, threshold, rearm, active, armed, created_at)
         VALUES (?, ?, ?, ?, 1, ?, ?)`,
      )
      .run(
        input.symbol,
        input.kind,
        new Big(input.threshold).toString(),
        input.rearm ? 1 : 0,
        this.startsArmed(input) ? 1 : 0,
        this.deps.now(),
      );
    return this.get(Number(result.lastInsertRowid));
  }

  /** Already true when switched on: it waits for the condition to stop, or it would fire at once. */
  private startsArmed(alert: Pick<PriceAlert, 'symbol' | 'kind' | 'threshold'>): boolean {
    const quote = this.deps.market.quote(alert.symbol);
    return !(quote && !quote.stale && conditionMet(alert.kind, alert.threshold, quote));
  }

  get(id: number): PriceAlert {
    const row = this.sqlite.prepare('SELECT * FROM price_alerts WHERE id = ?').get(id) as
      AlertRow | undefined;
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Avviso non trovato.');
    return this.toAlert(row);
  }

  setActive(id: number, active: boolean): PriceAlert {
    const armed = this.startsArmed(this.get(id));
    this.sqlite
      .prepare('UPDATE price_alerts SET active = ?, armed = ? WHERE id = ?')
      .run(active ? 1 : 0, armed ? 1 : 0, id);
    return this.get(id);
  }

  remove(id: number): void {
    const result = this.sqlite.prepare('DELETE FROM price_alerts WHERE id = ?').run(id);
    if (result.changes === 0) throw new AppError(404, 'NOT_FOUND', 'Avviso non trovato.');
  }

  evaluate(quote: Quote): void {
    if (quote.stale || quote.price === null) return;
    const rows = this.sqlite
      .prepare('SELECT * FROM price_alerts WHERE symbol = ? AND active = 1')
      .all(quote.symbol) as AlertRow[];
    for (const row of rows) {
      const met = conditionMet(row.kind, row.threshold, quote);
      if (!met) {
        if (row.armed === 0 && row.rearm === 1) {
          this.sqlite.prepare('UPDATE price_alerts SET armed = 1 WHERE id = ?').run(row.id);
        }
        continue;
      }
      if (row.armed === 0) continue;
      this.sqlite
        .prepare(
          'UPDATE price_alerts SET armed = 0, active = ?, last_triggered_at = ? WHERE id = ?',
        )
        .run(row.rearm === 1 ? 1 : 0, this.deps.now(), row.id);
      this.notify(row, quote);
    }
  }

  private notify(row: AlertRow, quote: Quote): void {
    const currency = quote.currency ? ` ${quote.currency}` : '';
    const threshold = priceFormat.format(Number(row.threshold));
    const title =
      row.kind === 'above'
        ? `${row.symbol} sopra ${threshold}${currency}`
        : row.kind === 'below'
          ? `${row.symbol} sotto ${threshold}${currency}`
          : `${row.symbol} si muove più del ${threshold}%`;
    const change =
      quote.changePercent === null ? '' : ` (${percentFormat.format(quote.changePercent)}% oggi)`;
    void this.deps.notifications
      .send({
        title,
        body: `Ora ${priceFormat.format(quote.price ?? 0)}${currency}${change}.${row.rearm === 1 ? '' : ' Avviso disattivato.'}`,
        url: `/mercati/${encodeURIComponent(row.symbol)}`,
        tag: `alert-${String(row.id)}`,
        priority: 4,
      })
      .catch((error: unknown) => {
        this.deps.log.error({ err: error }, 'price alert notification failed');
      });
  }
}
