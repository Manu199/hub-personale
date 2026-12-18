import type { z } from 'zod';
import {
  addDays,
  DEFAULT_EXPENSE_CATEGORIES,
  EXPENSE_TREND_MONTHS,
  type Expense,
  type ExpenseMonth,
  type expenseInputSchema,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { AppError } from '../../lib/errors';
import { localDateOf } from '../../lib/time';

type ExpenseInputData = z.output<typeof expenseInputSchema>;

interface ExpenseRow {
  id: number;
  amount_cents: number;
  category: string;
  note: string;
  date: string;
  created_at: number;
  wallet_record_id: string | null;
  wallet_state: 'pending' | 'synced' | 'failed' | null;
  wallet_error: string | null;
}

/** «Copia su Wallet» seen from the expenses (WalletService implements it). */
export interface WalletCopy {
  copyEnabled(): boolean;
  /** Something changed: copy it soon. */
  kick(): void;
}

/** "2026-12" → "2026-11". */
export function shiftMonth(month: string, delta: number): string {
  const [year = 0, monthNumber = 1] = month.split('-').map(Number);
  const index = year * 12 + (monthNumber - 1) + delta;
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;
}

function daysInMonth(month: string): number {
  const [year = 0, monthNumber = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
}

function toExpense(row: ExpenseRow): Expense {
  return {
    id: row.id,
    amountCents: row.amount_cents,
    category: row.category,
    note: row.note,
    date: row.date,
    createdAt: new Date(row.created_at).toISOString(),
    walletState: row.wallet_state,
    walletError: row.wallet_state === 'failed' ? row.wallet_error : null,
  };
}

/** Quick expenses with a monthly summary. Amounts are integer cents: no rounding surprises. */
export class ExpenseService {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly now: () => number,
    private readonly wallet: WalletCopy | null = null,
  ) {}

  private get sqlite() {
    return this.database.sqlite;
  }

  today(): string {
    return localDateOf(this.now());
  }

  private row(id: number): ExpenseRow {
    const row = this.sqlite.prepare('SELECT * FROM expenses WHERE id = ?').get(id) as
      ExpenseRow | undefined;
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Spesa non trovata.');
    return row;
  }

  /** Defaults first, then the other names already used (by how often). */
  categories(): string[] {
    const used = this.sqlite
      .prepare('SELECT category, COUNT(*) AS n FROM expenses GROUP BY category ORDER BY n DESC')
      .all() as { category: string; n: number }[];
    const result: string[] = [...DEFAULT_EXPENSE_CATEGORIES];
    const known = new Set(result.map((name) => name.toLowerCase()));
    for (const { category } of used) {
      if (known.has(category.toLowerCase())) continue;
      known.add(category.toLowerCase());
      result.push(category);
    }
    return result;
  }

  /** A typed category that matches an existing one only by case takes its spelling. */
  private canonicalCategory(name: string): string {
    const trimmed = name.trim();
    return (
      this.categories().find((category) => category.toLowerCase() === trimmed.toLowerCase()) ??
      trimmed
    );
  }

  private validateDate(date: string): void {
    if (date > this.today()) {
      throw new AppError(400, 'BAD_REQUEST', 'Una spesa non può essere nel futuro.');
    }
  }

  create(input: ExpenseInputData): Expense {
    this.validateDate(input.date);
    const now = this.now();
    const result = this.sqlite
      .prepare(
        `INSERT INTO expenses (amount_cents, category, note, date, created_at, updated_at, wallet_state)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.amountCents,
        this.canonicalCategory(input.category),
        input.note,
        input.date,
        now,
        now,
        this.wallet?.copyEnabled() ? 'pending' : null,
      );
    this.wallet?.kick();
    return toExpense(this.row(Number(result.lastInsertRowid)));
  }

  update(id: number, input: ExpenseInputData): Expense {
    const before = this.row(id);
    this.validateDate(input.date);
    // With the copy on, the change (or the whole expense, if it never reached Wallet) goes there.
    const walletState = this.wallet?.copyEnabled() ? 'pending' : before.wallet_state;
    this.sqlite
      .prepare(
        `UPDATE expenses SET amount_cents = ?, category = ?, note = ?, date = ?, updated_at = ?,
           wallet_state = ?, wallet_error = CASE WHEN wallet_state = 'failed' AND ? = 'failed' THEN wallet_error END
         WHERE id = ?`,
      )
      .run(
        input.amountCents,
        this.canonicalCategory(input.category),
        input.note,
        input.date,
        this.now(),
        walletState,
        walletState,
        id,
      );
    this.wallet?.kick();
    return toExpense(this.row(id));
  }

  /** Deleting an expense copied to Wallet deletes the Wallet record too. */
  delete(id: number): void {
    const row = this.row(id);
    this.sqlite.transaction(() => {
      this.sqlite.prepare('DELETE FROM expenses WHERE id = ?').run(id);
      if (row.wallet_record_id !== null) {
        this.sqlite
          .prepare('INSERT OR IGNORE INTO wallet_deletions (record_id, created_at) VALUES (?, ?)')
          .run(row.wallet_record_id, this.now());
      }
    })();
    if (row.wallet_record_id !== null) this.wallet?.kick();
  }

  private total(from: string, toExclusive: string): number {
    const row = this.sqlite
      .prepare(
        'SELECT COALESCE(SUM(amount_cents), 0) AS total FROM expenses WHERE date >= ? AND date < ?',
      )
      .get(from, toExclusive) as { total: number };
    return row.total;
  }

  /** Everything the "Spese" page shows for one month (default: this month). */
  month(month = this.today().slice(0, 7)): ExpenseMonth {
    const first = `${month}-01`;
    const next = `${shiftMonth(month, 1)}-01`;
    const rows = this.sqlite
      .prepare(
        `SELECT * FROM expenses WHERE date >= ? AND date < ?
         ORDER BY date DESC, created_at DESC, id DESC`,
      )
      .all(first, next) as ExpenseRow[];
    const expenses = rows.map(toExpense);

    const byCategory = new Map<string, { totalCents: number; count: number }>();
    for (const expense of expenses) {
      const category = byCategory.get(expense.category) ?? { totalCents: 0, count: 0 };
      category.totalCents += expense.amountCents;
      category.count += 1;
      byCategory.set(expense.category, category);
    }

    const trend: ExpenseMonth['trend'] = [];
    for (let back = EXPENSE_TREND_MONTHS - 1; back >= 0; back -= 1) {
      const item = shiftMonth(month, -back);
      trend.push({
        month: item,
        totalCents: this.total(`${item}-01`, `${shiftMonth(item, 1)}-01`),
      });
    }

    const previous = shiftMonth(month, -1);
    return {
      month,
      expenses,
      totalCents: expenses.reduce((sum, expense) => sum + expense.amountCents, 0),
      previousTotalCents: this.total(`${previous}-01`, first),
      byCategory: [...byCategory.entries()]
        .map(([category, value]) => ({ category, ...value }))
        .sort((a, b) => b.totalCents - a.totalCents),
      trend,
      categories: this.categories(),
    };
  }

  /**
   * Home widget: this month so far, and the previous month up to the same day (on 10 December,
   * 1-10 November), so the comparison is fair.
   */
  homeSummary(): { month: string; totalCents: number; previousTotalCents: number } {
    const today = this.today();
    const month = today.slice(0, 7);
    const previous = shiftMonth(month, -1);
    const day = Math.min(Number(today.slice(8, 10)), daysInMonth(previous));
    return {
      month,
      totalCents: this.total(`${month}-01`, addDays(today, 1)),
      previousTotalCents: this.total(
        `${previous}-01`,
        addDays(`${previous}-${String(day).padStart(2, '0')}`, 1),
      ),
    };
  }
}
