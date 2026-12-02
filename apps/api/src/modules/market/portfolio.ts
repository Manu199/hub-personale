import Big from 'big.js';
import type { z } from 'zod';
import type { Portfolio, Position, positionInputSchema } from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { AppError } from '../../lib/errors';
import type { FxRates, FxService } from '../../integrations/market/fx';
import type { MarketService } from './service';

type PositionInputData = z.output<typeof positionInputSchema>;

interface PositionRow {
  id: number;
  symbol: string;
  quantity: string;
  avg_price: string;
  currency: string;
  note: string;
}

/** Money is shown with 2 decimals, prices keep up to 6, percentages 2. */
const money = (value: Big) => value.round(2, Big.roundHalfUp).toFixed(2);
const percent = (value: Big) => value.round(2, Big.roundHalfUp).toFixed(2);

/**
 * Converts an amount in `currency` to euros with the ECB rates (rates.USD = dollars per euro).
 * Pence-quoted London prices ("GBp") are pounds / 100.
 */
export function toEur(amount: Big, currency: string, fx: FxRates | null): Big | null {
  if (currency === 'EUR') return amount;
  if (currency === 'GBp' || currency === 'GBX') {
    const pounds = toEur(amount.div(100), 'GBP', fx);
    return pounds;
  }
  const rate = fx?.rates[currency.toUpperCase()];
  if (!rate) return null;
  return amount.div(new Big(rate));
}

/**
 * Portfolio positions and their value. All maths in decimal (big.js), never floats: P/L and
 * conversions add up to the cent.
 */
export class PortfolioService {
  constructor(
    private readonly deps: {
      database: DatabaseHandle;
      market: MarketService;
      fx: FxService;
      now: () => number;
    },
  ) {}

  private get sqlite() {
    return this.deps.database.sqlite;
  }

  private row(id: number): PositionRow {
    const row = this.sqlite.prepare('SELECT * FROM positions WHERE id = ?').get(id) as
      PositionRow | undefined;
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Posizione non trovata.');
    return row;
  }

  async create(input: PositionInputData): Promise<Portfolio> {
    // Validates the symbol and primes its price.
    if (!this.deps.market.quote(input.symbol)) await this.deps.market.describe(input.symbol);
    const now = this.deps.now();
    this.sqlite
      .prepare(
        `INSERT INTO positions (symbol, quantity, avg_price, currency, note, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.symbol,
        new Big(input.quantity).toString(),
        new Big(input.avgPrice).toString(),
        input.currency,
        input.note,
        now,
        now,
      );
    return this.portfolio();
  }

  async update(id: number, input: PositionInputData): Promise<Portfolio> {
    const row = this.row(id);
    if (row.symbol !== input.symbol && !this.deps.market.quote(input.symbol)) {
      await this.deps.market.describe(input.symbol);
    }
    this.sqlite
      .prepare(
        'UPDATE positions SET symbol = ?, quantity = ?, avg_price = ?, currency = ?, note = ?, updated_at = ? WHERE id = ?',
      )
      .run(
        input.symbol,
        new Big(input.quantity).toString(),
        new Big(input.avgPrice).toString(),
        input.currency,
        input.note,
        this.deps.now(),
        id,
      );
    return this.portfolio();
  }

  async remove(id: number): Promise<Portfolio> {
    this.row(id);
    this.sqlite.prepare('DELETE FROM positions WHERE id = ?').run(id);
    return this.portfolio();
  }

  async portfolio(): Promise<Portfolio> {
    const fx = await this.deps.fx.rates();
    const rows = this.sqlite
      .prepare('SELECT * FROM positions ORDER BY symbol, id')
      .all() as PositionRow[];
    const names = new Map(
      (
        this.sqlite.prepare('SELECT symbol, name FROM watchlist').all() as {
          symbol: string;
          name: string;
        }[]
      ).map((row) => [row.symbol, row.name]),
    );
    let marketValueEur = new Big(0);
    let costEur = new Big(0);
    let dayChangeEur = new Big(0);
    let missing = 0;

    const positions: Position[] = rows.map((row) => {
      const quote = this.deps.market.quote(row.symbol);
      const quantity = new Big(row.quantity);
      const cost = quantity.times(new Big(row.avg_price));
      const costInEur = toEur(cost, row.currency, fx);
      // The quote's own currency wins for the market value (the user may have bought in EUR a
      // stock quoted in USD): the cost stays in the currency the user entered.
      const quoteCurrency = quote?.currency ?? row.currency;
      const price =
        quote?.price === null || quote?.price === undefined ? null : new Big(quote.price);
      const value = price ? quantity.times(price) : null;
      const valueEur = value ? toEur(value, quoteCurrency, fx) : null;
      const dayChange =
        quote?.change === null || quote?.change === undefined
          ? null
          : quantity.times(new Big(quote.change));
      const dayChangeInEur = dayChange ? toEur(dayChange, quoteCurrency, fx) : null;
      const plEur = valueEur && costInEur ? valueEur.minus(costInEur) : null;

      if (valueEur && costInEur) {
        marketValueEur = marketValueEur.plus(valueEur);
        costEur = costEur.plus(costInEur);
        if (dayChangeInEur) dayChangeEur = dayChangeEur.plus(dayChangeInEur);
      } else {
        missing += 1;
      }
      return {
        id: row.id,
        symbol: row.symbol,
        name: names.get(row.symbol) ?? row.symbol,
        quantity: row.quantity,
        avgPrice: row.avg_price,
        currency: row.currency,
        note: row.note,
        price: price ? price.toString() : null,
        marketValue: value ? money(value) : null,
        marketValueEur: valueEur ? money(valueEur) : null,
        costEur: costInEur ? money(costInEur) : null,
        dayChangeEur: dayChangeInEur ? money(dayChangeInEur) : null,
        totalPlEur: plEur ? money(plEur) : null,
        totalPlPercent:
          plEur && costInEur && !costInEur.eq(0) ? percent(plEur.div(costInEur).times(100)) : null,
        quote,
      };
    });

    const totalPl = marketValueEur.minus(costEur);
    return {
      positions,
      totals: {
        marketValueEur: money(marketValueEur),
        costEur: money(costEur),
        dayChangeEur: money(dayChangeEur),
        totalPlEur: money(totalPl),
        totalPlPercent: costEur.eq(0) ? null : percent(totalPl.div(costEur).times(100)),
        missing,
      },
      fx: { date: fx?.date ?? null, rates: fx?.rates ?? {} },
    };
  }
}
