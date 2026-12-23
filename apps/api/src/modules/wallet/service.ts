import { z } from 'zod';
import {
  walletSyncSettingsSchema,
  type WalletAccount,
  type WalletCategory,
  type WalletCategoryTotal,
  type WalletMonth,
  type WalletOverview,
  type WalletRecord,
  type WalletStatus,
  type WalletSummary,
  type WalletSyncSettings,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import type { FxService } from '../../integrations/market/fx';
import {
  CREATE_BATCH,
  DELETE_BATCH,
  PATCH_BATCH,
  WalletError,
  type WalletClient,
  type WalletWriteResult,
} from '../../integrations/wallet/client';
import { AppError } from '../../lib/errors';
import { fromRomeWallTime, localDateOf } from '../../lib/time';
import { getSetting, setSetting } from '../settings/repo';
import { shiftMonth } from '../expenses/service';

/**
 * Wallet by BudgetBakers inside QG: balances, the records of a month with a summary by category,
 * and «Copia su Wallet» (QG quick expenses become Wallet records).
 *
 * Wallet allows 300 requests an hour, so every answer is saved in the settings and reused:
 * balances and the current month for 10 minutes, past months for an hour, categories for a day
 * («Aggiorna» skips the wait). When Wallet does not answer, the last copy is served as stale.
 */

const FRESH_MS = 10 * 60_000;
const PAST_MONTH_MS = 60 * 60_000;
const CATEGORIES_MS = 24 * 60 * 60_000;
/** After a change, the copy to Wallet starts this much later (several quick edits, one call). */
const PUSH_DELAY_MS = 2_000;

const KEYS = {
  sync: 'wallet.sync',
  overview: 'wallet.overview',
  categories: 'wallet.categories',
  lastError: 'wallet.lastError',
  sending: 'wallet.sending',
  month: (month: string) => `wallet.month.${month}`,
} as const;

const DEFAULT_SYNC: WalletSyncSettings = { enabled: false, accountId: null, categoryMap: {} };

const savedAccountSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  currency: z.string(),
  balanceCents: z.number().int(),
  color: z.string().nullable(),
  archived: z.boolean(),
  excludeFromStats: z.boolean(),
});
const savedOverviewSchema = z.object({
  accounts: z.array(savedAccountSchema),
  fetchedAt: z.number(),
});
type SavedOverview = z.infer<typeof savedOverviewSchema>;

const savedRecordSchema = z.object({
  id: z.string(),
  date: z.string(),
  amountCents: z.number().int(),
  currency: z.string(),
  amountEurCents: z.number().int().nullable(),
  category: z.string(),
  categoryColor: z.string().nullable(),
  accountName: z.string(),
  note: z.string(),
  counterParty: z.string(),
  transfer: z.boolean(),
});
const savedMonthSchema = z.object({
  records: z.array(savedRecordSchema),
  fetchedAt: z.number(),
});
type SavedMonth = z.infer<typeof savedMonthSchema>;
type SavedRecord = z.infer<typeof savedRecordSchema>;

const savedCategoriesSchema = z.object({
  categories: z.array(z.object({ id: z.string(), name: z.string(), group: z.string() })),
  fetchedAt: z.number(),
});
type SavedCategories = z.infer<typeof savedCategoriesSchema>;

interface Cached<T> {
  value: T;
  stale: boolean;
}

interface PendingExpense {
  id: number;
  amount_cents: number;
  category: string;
  note: string;
  date: string;
  updated_at: number;
  wallet_record_id: string | null;
}

/**
 * The new expenses being sent, saved before the request: if the answer gets lost, Wallet may have
 * created them, and the next round looks for them instead of creating them twice.
 */
const sendingSchema = z.object({
  accountId: z.string(),
  items: z.array(
    z.object({
      id: z.number(),
      date: z.string(),
      updatedAt: z.number(),
      amount: z.number(),
      note: z.string(),
      recordDate: z.string(),
    }),
  ),
});

/** Decimal amount → cents, without float noise (12.3 → 1230). */
function cents(value: number): number {
  return Math.round(value * 100);
}

export interface WalletDeps {
  database: DatabaseHandle;
  client: WalletClient | null;
  fx: FxService;
  log: { warn: (data: object, message: string) => void };
  now: () => number;
}

export class WalletService {
  private readonly loading = new Map<string, Promise<unknown>>();
  /** Months whose saved copy is out of date because QG just wrote to Wallet. */
  private readonly dirty = new Set<string>();
  /** The balances changed because QG just wrote to Wallet. */
  private overviewDirty = false;
  private pushTimer: NodeJS.Timeout | null = null;
  private pushing: Promise<void> | null = null;
  /** Wallet asked to slow down (429) or is still copying data (409): no writes before this. */
  private pausedUntil = 0;

  constructor(private readonly deps: WalletDeps) {}

  private get db() {
    return this.deps.database.db;
  }

  private get sqlite() {
    return this.deps.database.sqlite;
  }

  private requireClient(): WalletClient {
    if (!this.deps.client) {
      throw new AppError(
        503,
        'WALLET_NOT_CONFIGURED',
        'Wallet non è collegato: imposta WALLET_API_TOKEN nel .env del server.',
      );
    }
    return this.deps.client;
  }

  private save(key: string, value: unknown): void {
    setSetting(this.db, key, value, new Date(this.deps.now()));
  }

  private forgetSending(): void {
    this.sqlite.prepare('DELETE FROM settings WHERE key = ?').run(KEYS.sending);
  }

  private recordError(error: string | null): void {
    this.save(KEYS.lastError, { message: error });
  }

  /** Runs `load` once even when several requests ask at the same time. */
  private once<T>(key: string, load: () => Promise<T>): Promise<T> {
    const running = this.loading.get(key) as Promise<T> | undefined;
    if (running) return running;
    const started = load().finally(() => {
      this.loading.delete(key);
    });
    this.loading.set(key, started);
    return started;
  }

  /**
   * The saved copy when it is younger than `maxAge`, otherwise a fresh answer; on a Wallet
   * failure the saved copy (stale) or a 502.
   */
  private async cached<T extends { fetchedAt: number }>(
    key: string,
    schema: z.ZodType<T>,
    maxAge: number,
    refresh: boolean,
    fetch: () => Promise<T>,
  ): Promise<Cached<T>> {
    const saved = getSetting(this.db, key, schema.nullable(), null);
    if (!refresh && saved && this.deps.now() - saved.fetchedAt < maxAge) {
      return { value: saved, stale: false };
    }
    return this.once(key, async () => {
      try {
        const value = await fetch();
        this.save(key, value);
        this.recordError(null);
        return { value, stale: false };
      } catch (error) {
        if (!(error instanceof WalletError)) throw error;
        this.recordError(error.message);
        this.deps.log.warn({ kind: error.kind }, `Wallet: ${error.message}`);
        if (saved) return { value: saved, stale: true };
        throw new AppError(502, 'WALLET_OFFLINE', error.message);
      }
    });
  }

  // --- Reading ---------------------------------------------------------------------------

  private async savedOverview(refresh: boolean): Promise<Cached<SavedOverview>> {
    const client = this.requireClient();
    const force = refresh || this.overviewDirty;
    this.overviewDirty = false;
    return this.cached(KEYS.overview, savedOverviewSchema, FRESH_MS, force, async () => ({
      accounts: (await client.accounts()).map((account) => ({
        id: account.id,
        name: account.name,
        type: account.type,
        currency: account.currency,
        balanceCents: cents(account.balance),
        color: account.color,
        archived: account.archived,
        excludeFromStats: account.excludeFromStats,
      })),
      fetchedAt: this.deps.now(),
    }));
  }

  async overview(refresh = false): Promise<WalletOverview> {
    const { value, stale } = await this.savedOverview(refresh);
    const rates = (await this.deps.fx.rates())?.rates ?? { EUR: 1 };
    const accounts: WalletAccount[] = value.accounts
      .filter((account) => !account.archived)
      .map((account) => {
        const rate = account.currency === 'EUR' ? 1 : rates[account.currency];
        return {
          id: account.id,
          name: account.name,
          type: account.type,
          currency: account.currency,
          balanceCents: account.balanceCents,
          balanceEurCents: rate ? Math.round(account.balanceCents / rate) : null,
          color: account.color,
          excludedFromTotal: account.excludeFromStats,
        };
      });
    return {
      accounts,
      totalEurCents: accounts.reduce(
        (total, account) =>
          account.excludedFromTotal ? total : total + (account.balanceEurCents ?? 0),
        0,
      ),
      fetchedAt: new Date(value.fetchedAt).toISOString(),
      stale,
    };
  }

  private async savedMonth(month: string, refresh: boolean): Promise<Cached<SavedMonth>> {
    const client = this.requireClient();
    const current = localDateOf(this.deps.now()).slice(0, 7);
    const maxAge = month >= current ? FRESH_MS : PAST_MONTH_MS;
    const force = refresh || this.dirty.delete(month);
    const from = new Date(fromRomeWallTime(`${month}-01`, 0, 0)).toISOString();
    const to = new Date(fromRomeWallTime(`${shiftMonth(month, 1)}-01`, 0, 0)).toISOString();
    return this.cached(KEYS.month(month), savedMonthSchema, maxAge, force, async () => ({
      records: (await client.records(from, to))
        .filter((record) => !record.void)
        .map((record) => ({
          id: record.id,
          date: localDateOf(record.recordedAt),
          amountCents: cents(record.amount),
          currency: record.currency,
          amountEurCents: record.amountEur === null ? null : cents(record.amountEur),
          category: record.category || 'Senza categoria',
          categoryColor: record.categoryColor,
          accountName: record.accountName,
          note: record.note,
          counterParty: record.counterParty,
          transfer: record.transfer,
        }))
        .sort((a, b) => b.date.localeCompare(a.date)),
      fetchedAt: this.deps.now(),
    }));
  }

  /** Wallet record ids that QG created from quick expenses. */
  private qgRecordIds(): Set<string> {
    const rows = this.sqlite
      .prepare('SELECT wallet_record_id AS id FROM expenses WHERE wallet_record_id IS NOT NULL')
      .all() as { id: string }[];
    return new Set(rows.map((row) => row.id));
  }

  private static totals(records: SavedRecord[], untilDay = 31) {
    let expense = 0;
    let income = 0;
    const byCategory = new Map<string, { color: string | null; total: number; count: number }>();
    for (const record of records) {
      if (record.transfer || record.amountEurCents === null) continue;
      if (Number(record.date.slice(8, 10)) > untilDay) continue;
      if (record.amountEurCents < 0) {
        expense -= record.amountEurCents;
        const item = byCategory.get(record.category) ?? {
          color: record.categoryColor,
          total: 0,
          count: 0,
        };
        item.total -= record.amountEurCents;
        item.count += 1;
        byCategory.set(record.category, item);
      } else {
        income += record.amountEurCents;
      }
    }
    return { expense, income, byCategory };
  }

  async month(month: string, refresh = false): Promise<WalletMonth> {
    const current = await this.savedMonth(month, refresh);
    const previous = await this.savedMonth(shiftMonth(month, -1), false);
    const now = WalletService.totals(current.value.records);
    const before = WalletService.totals(previous.value.records);
    const names = new Set([...now.byCategory.keys(), ...before.byCategory.keys()]);
    const byCategory: WalletCategoryTotal[] = [...names]
      .map((category) => {
        const item = now.byCategory.get(category);
        const old = before.byCategory.get(category);
        return {
          category,
          color: item?.color ?? old?.color ?? null,
          totalCents: item?.total ?? 0,
          previousCents: old?.total ?? 0,
          count: item?.count ?? 0,
        };
      })
      .sort((a, b) => b.totalCents - a.totalCents || b.previousCents - a.previousCents);
    const fromQg = this.qgRecordIds();
    const records: WalletRecord[] = current.value.records.map((record) => ({
      ...record,
      fromQg: fromQg.has(record.id),
    }));
    return {
      month,
      records,
      expenseCents: now.expense,
      incomeCents: now.income,
      previousExpenseCents: before.expense,
      previousIncomeCents: before.income,
      byCategory,
      fetchedAt: new Date(current.value.fetchedAt).toISOString(),
      stale: current.stale || previous.stale,
    };
  }

  /** The Home box: balances, and this month against last month up to the same day. */
  async summary(): Promise<WalletSummary> {
    const today = localDateOf(this.deps.now());
    const month = today.slice(0, 7);
    const overview = await this.overview();
    const current = await this.savedMonth(month, false);
    const previous = await this.savedMonth(shiftMonth(month, -1), false);
    const day = Number(today.slice(8, 10));
    return {
      month,
      accounts: overview.accounts,
      totalEurCents: overview.totalEurCents,
      expenseCents: WalletService.totals(current.value.records).expense,
      previousToDateCents: WalletService.totals(previous.value.records, day).expense,
      fetchedAt: overview.fetchedAt,
      stale: overview.stale || current.stale || previous.stale,
    };
  }

  async categories(refresh = false): Promise<WalletCategory[]> {
    const client = this.requireClient();
    const { value } = await this.cached<SavedCategories>(
      KEYS.categories,
      savedCategoriesSchema,
      CATEGORIES_MS,
      refresh,
      async () => ({ categories: await client.categories(), fetchedAt: this.deps.now() }),
    );
    return [...value.categories].sort(
      (a, b) => a.group.localeCompare(b.group, 'it') || a.name.localeCompare(b.name, 'it'),
    );
  }

  // --- «Copia su Wallet» -------------------------------------------------------------------

  syncSettings(): WalletSyncSettings {
    return getSetting(this.db, KEYS.sync, walletSyncSettingsSchema, DEFAULT_SYNC);
  }

  /** Whether new and changed QG expenses should be copied to Wallet. */
  copyEnabled(): boolean {
    const settings = this.syncSettings();
    return this.deps.client !== null && settings.enabled && settings.accountId !== null;
  }

  async saveSyncSettings(input: WalletSyncSettings): Promise<WalletSyncSettings> {
    if (input.enabled) {
      if (!input.accountId) {
        throw new AppError(400, 'BAD_REQUEST', 'Scegli il conto di Wallet dove copiare le spese.');
      }
      const overview = await this.overview();
      const account = overview.accounts.find((item) => item.id === input.accountId);
      if (!account) {
        throw new AppError(400, 'BAD_REQUEST', 'Questo conto non esiste più in Wallet.');
      }
      if (account.currency !== 'EUR') {
        throw new AppError(
          400,
          'BAD_REQUEST',
          'Scegli un conto in euro: le spese di QG sono in euro.',
        );
      }
    }
    const categoryMap = Object.fromEntries(
      Object.entries(input.categoryMap).filter(([name, id]) => name.trim() !== '' && id !== ''),
    );
    const settings: WalletSyncSettings = { ...input, categoryMap };
    this.save(KEYS.sync, settings);
    return settings;
  }

  status(): WalletStatus {
    const count = (state: string) =>
      (
        this.sqlite
          .prepare('SELECT COUNT(*) AS n FROM expenses WHERE wallet_state = ?')
          .get(state) as { n: number }
      ).n;
    const deletions = (
      this.sqlite.prepare('SELECT COUNT(*) AS n FROM wallet_deletions').get() as { n: number }
    ).n;
    return {
      configured: this.deps.client !== null,
      sync: this.syncSettings(),
      pending: count('pending') + deletions,
      failed: count('failed'),
      lastError: getSetting(this.db, KEYS.lastError, z.object({ message: z.string().nullable() }), {
        message: null,
      }).message,
    };
  }

  /** Called by the expenses: copy soon (several quick changes end up in one round). */
  kick(): void {
    if (!this.deps.client) return;
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => {
      this.pushTimer = null;
      void this.push().catch((error: unknown) => {
        this.deps.log.warn({ error }, 'Wallet: copia delle spese non riuscita');
      });
    }, PUSH_DELAY_MS);
    this.pushTimer.unref();
  }

  stop(): void {
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = null;
  }

  /** Sends pending deletions, new expenses and changes. One round at a time. */
  push(): Promise<void> {
    this.pushing ??= this.runPush().finally(() => {
      this.pushing = null;
    });
    return this.pushing;
  }

  /** Expenses Wallet refused: try them again (after fixing the category or the account). */
  retryFailed(): void {
    this.sqlite
      .prepare(
        "UPDATE expenses SET wallet_state = 'pending', wallet_error = NULL WHERE wallet_state = 'failed'",
      )
      .run();
    this.kick();
  }

  private async runPush(): Promise<void> {
    const client = this.deps.client;
    if (!client || this.deps.now() < this.pausedUntil) return;
    const settings = this.syncSettings();
    try {
      await this.pushDeletions(client);
      if (settings.enabled && settings.accountId) {
        await this.findSent(client);
        await this.pushCreates(client, settings, settings.accountId);
        await this.pushUpdates(client, settings);
      }
      this.recordError(null);
    } catch (error) {
      if (!(error instanceof WalletError)) throw error;
      if (error.retryAfterMs !== null) this.pausedUntil = this.deps.now() + error.retryAfterMs;
      this.recordError(error.message);
      this.deps.log.warn({ kind: error.kind }, `Wallet: ${error.message}`);
    }
  }

  private markDirty(date: string): void {
    this.dirty.add(date.slice(0, 7));
    this.overviewDirty = true;
  }

  private walletCategory(settings: WalletSyncSettings, category: string): string | null {
    const key = Object.keys(settings.categoryMap).find(
      (name) => name.toLowerCase() === category.toLowerCase(),
    );
    return key === undefined ? null : (settings.categoryMap[key] ?? null);
  }

  private recordFields(settings: WalletSyncSettings, expense: PendingExpense) {
    const categoryId = this.walletCategory(settings, expense.category);
    // Without a matching Wallet category, the QG one is kept in the note.
    const note = categoryId
      ? expense.note
      : [expense.category, expense.note].filter((part) => part !== '').join(' · ');
    return {
      amount: -expense.amount_cents / 100,
      categoryId,
      note: note.slice(0, 255),
      // Midday in Italy: the record lands on the same day whatever the time zone of the app.
      recordDate: new Date(fromRomeWallTime(expense.date, 12, 0)).toISOString(),
    };
  }

  private applyResults(
    expenses: Pick<PendingExpense, 'id' | 'date' | 'updated_at'>[],
    results: WalletWriteResult[],
    created: boolean,
  ): void {
    const done = this.sqlite.prepare(
      // The record id is kept even if the expense changed meanwhile (that change stays pending).
      `UPDATE expenses SET wallet_record_id = COALESCE(?, wallet_record_id),
         wallet_state = CASE WHEN updated_at = ? THEN 'synced' ELSE wallet_state END,
         wallet_error = CASE WHEN updated_at = ? THEN NULL ELSE wallet_error END
       WHERE id = ? AND wallet_state = 'pending'`,
    );
    const failed = this.sqlite.prepare(
      "UPDATE expenses SET wallet_state = 'failed', wallet_error = ? WHERE id = ? AND wallet_state = 'pending' AND updated_at = ?",
    );
    const exists = this.sqlite.prepare('SELECT 1 FROM expenses WHERE id = ?');
    const orphan = this.sqlite.prepare(
      'INSERT OR IGNORE INTO wallet_deletions (record_id, created_at) VALUES (?, ?)',
    );
    expenses.forEach((expense, index) => {
      const result = results[index];
      if (!result) return;
      if (result.ok) {
        const changed = done.run(
          created ? result.id : null,
          expense.updated_at,
          expense.updated_at,
          expense.id,
        ).changes;
        // Deleted in QG while Wallet was creating it: delete the new record as well.
        if (created && changed === 0 && result.id !== null && !exists.get(expense.id)) {
          orphan.run(result.id, this.deps.now());
        }
        this.markDirty(expense.date);
      } else if (result.permanent) {
        failed.run(result.error, expense.id, expense.updated_at);
      }
      // Other failures stay pending: the next round tries again.
    });
  }

  /** After a lost answer: links the expenses Wallet did create, so they are not sent again. */
  private async findSent(client: WalletClient): Promise<void> {
    const sending = getSetting(this.db, KEYS.sending, sendingSchema.nullable(), null);
    if (!sending) return;
    const times = sending.items.map((item) => Date.parse(item.recordDate));
    const records = await client.records(
      new Date(Math.min(...times)).toISOString(),
      new Date(Math.max(...times) + 1000).toISOString(),
    );
    const known = this.sqlite.prepare(
      `SELECT 1 FROM expenses WHERE wallet_record_id = @id
       UNION SELECT 1 FROM wallet_deletions WHERE record_id = @id`,
    );
    const free = records.filter(
      (record) =>
        record.accountId === sending.accountId && !record.void && !known.get({ id: record.id }),
    );
    const results = sending.items.map((item): WalletWriteResult => {
      const index = free.findIndex(
        (record) =>
          cents(record.amount) === cents(item.amount) &&
          record.recordedAt === Date.parse(item.recordDate) &&
          record.note.trim() === item.note.trim(),
      );
      const [found] = index === -1 ? [] : free.splice(index, 1);
      return { ok: found !== undefined, id: found?.id ?? null, error: null, permanent: false };
    });
    this.applyResults(
      sending.items.map(({ id, date, updatedAt }) => ({ id, date, updated_at: updatedAt })),
      results,
      true,
    );
    this.forgetSending();
  }

  private async pushCreates(
    client: WalletClient,
    settings: WalletSyncSettings,
    accountId: string,
  ): Promise<void> {
    const rows = this.sqlite
      .prepare(
        "SELECT * FROM expenses WHERE wallet_state = 'pending' AND wallet_record_id IS NULL ORDER BY id",
      )
      .all() as PendingExpense[];
    for (let start = 0; start < rows.length; start += CREATE_BATCH) {
      const batch = rows.slice(start, start + CREATE_BATCH);
      const records = batch.map((expense) => {
        const { categoryId, ...fields } = this.recordFields(settings, expense);
        return { accountId, ...fields, ...(categoryId ? { categoryId } : {}) };
      });
      this.save(KEYS.sending, {
        accountId,
        items: batch.map(({ id, date, updated_at }, index) => ({
          id,
          date,
          updatedAt: updated_at,
          amount: records[index]?.amount,
          note: records[index]?.note,
          recordDate: records[index]?.recordDate,
        })),
      });
      let results: WalletWriteResult[];
      try {
        results = await client.createRecords(records);
      } catch (error) {
        // Refused before doing anything: nothing to look for.
        if (error instanceof WalletError && error.kind !== 'offline') {
          this.forgetSending();
        }
        throw error;
      }
      this.applyResults(batch, results, true);
      this.forgetSending();
    }
  }

  private async pushUpdates(client: WalletClient, settings: WalletSyncSettings): Promise<void> {
    const rows = this.sqlite
      .prepare(
        "SELECT * FROM expenses WHERE wallet_state = 'pending' AND wallet_record_id IS NOT NULL ORDER BY id",
      )
      .all() as PendingExpense[];
    for (let start = 0; start < rows.length; start += PATCH_BATCH) {
      const batch = rows.slice(start, start + PATCH_BATCH);
      const results = await client.updateRecords(
        batch.map((expense) => ({
          id: expense.wallet_record_id ?? '',
          ...this.recordFields(settings, expense),
        })),
      );
      this.applyResults(batch, results, false);
    }
  }

  private async pushDeletions(client: WalletClient): Promise<void> {
    const ids = (
      this.sqlite
        .prepare('SELECT record_id AS id FROM wallet_deletions ORDER BY created_at')
        .all() as {
        id: string;
      }[]
    ).map((row) => row.id);
    const remove = this.sqlite.prepare('DELETE FROM wallet_deletions WHERE record_id = ?');
    for (let start = 0; start < ids.length; start += DELETE_BATCH) {
      const batch = ids.slice(start, start + DELETE_BATCH);
      const results = await client.deleteRecords(batch);
      batch.forEach((id, index) => {
        const result = results[index];
        // A refused delete (already gone in Wallet, or not deletable) is not retried forever.
        if (result && (result.ok || result.permanent)) remove.run(id);
      });
      // The month of a deleted record is not known here: refresh this month and the last.
      const month = localDateOf(this.deps.now()).slice(0, 7);
      this.dirty.add(month);
      this.dirty.add(shiftMonth(month, -1));
      this.overviewDirty = true;
    }
  }
}
