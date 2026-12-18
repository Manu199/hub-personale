import { z } from 'zod';

/**
 * Wallet by BudgetBakers, read through its REST API (Premium token in WALLET_API_TOKEN).
 * Amounts are integer cents like the QG expenses: negative = money out. Totals are in euro
 * (Wallet converts the records; account balances use the ECB rates QG already keeps).
 */

/** "2026-12". */
export const walletMonthIdSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: 'Mese non valido (AAAA-MM).' });

export const walletAccountSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Wallet account type: General, Cash, CurrentAccount, CreditCard, SavingAccount… */
  type: z.string(),
  currency: z.string(),
  /** In the account currency. */
  balanceCents: z.number().int(),
  /** The same balance in euro; null when there is no exchange rate for the currency. */
  balanceEurCents: z.number().int().nullable(),
  /** "#21c08b"; null when Wallet has none. */
  color: z.string().nullable(),
  /** Accounts left out of the statistics in Wallet are also left out of the QG total. */
  excludedFromTotal: z.boolean(),
});
export type WalletAccount = z.infer<typeof walletAccountSchema>;

export const walletOverviewSchema = z.object({
  accounts: z.array(walletAccountSchema),
  /** Sum of the accounts in euro (those without a rate and the excluded ones are left out). */
  totalEurCents: z.number().int(),
  fetchedAt: z.iso.datetime(),
  /** Wallet did not answer: this is the last saved copy. */
  stale: z.boolean(),
});
export type WalletOverview = z.infer<typeof walletOverviewSchema>;

export const walletRecordSchema = z.object({
  id: z.string(),
  /** "2026-12-04", Italian calendar day. */
  date: z.string(),
  /** In the record currency; negative = expense. */
  amountCents: z.number().int(),
  currency: z.string(),
  /** In euro; null when Wallet could not convert it. */
  amountEurCents: z.number().int().nullable(),
  category: z.string(),
  categoryColor: z.string().nullable(),
  accountName: z.string(),
  note: z.string(),
  counterParty: z.string(),
  /** Moves between two of your accounts: shown, never counted as spending or income. */
  transfer: z.boolean(),
  /** Created by QG from a quick expense (option «Copia su Wallet»). */
  fromQg: z.boolean(),
});
export type WalletRecord = z.infer<typeof walletRecordSchema>;

export const walletCategoryTotalSchema = z.object({
  category: z.string(),
  color: z.string().nullable(),
  /** Spent this month, in euro cents (positive). */
  totalCents: z.number().int(),
  /** Spent in the same category the month before. */
  previousCents: z.number().int(),
  count: z.number().int(),
});
export type WalletCategoryTotal = z.infer<typeof walletCategoryTotalSchema>;

export const walletMonthSchema = z.object({
  month: walletMonthIdSchema,
  /** Newest first. */
  records: z.array(walletRecordSchema),
  /** Positive euro cents; transfers excluded. */
  expenseCents: z.number().int(),
  incomeCents: z.number().int(),
  previousExpenseCents: z.number().int(),
  previousIncomeCents: z.number().int(),
  /** Biggest first; categories only spent in last month are listed too, at zero. */
  byCategory: z.array(walletCategoryTotalSchema),
  fetchedAt: z.iso.datetime(),
  stale: z.boolean(),
});
export type WalletMonth = z.infer<typeof walletMonthSchema>;

/** The Home box: balances and this month against last month up to the same day. */
export const walletSummarySchema = z.object({
  month: walletMonthIdSchema,
  accounts: z.array(walletAccountSchema),
  totalEurCents: z.number().int(),
  expenseCents: z.number().int(),
  previousToDateCents: z.number().int(),
  fetchedAt: z.iso.datetime(),
  stale: z.boolean(),
});
export type WalletSummary = z.infer<typeof walletSummarySchema>;

export const walletCategorySchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Name of the Wallet group ("Cibo e bevande"…), to sort the list. */
  group: z.string(),
});
export type WalletCategory = z.infer<typeof walletCategorySchema>;

/** «Copia su Wallet»: QG quick expenses also become Wallet records. */
export const walletSyncSettingsSchema = z.object({
  enabled: z.boolean(),
  /** The Wallet account the expenses go to (an account in euro). */
  accountId: z.string().nullable(),
  /** QG category name → Wallet category id; missing ones go to Wallet without a category. */
  categoryMap: z.record(z.string(), z.string()),
});
export type WalletSyncSettings = z.infer<typeof walletSyncSettingsSchema>;

export const walletStatusSchema = z.object({
  configured: z.boolean(),
  sync: walletSyncSettingsSchema,
  /** Expenses waiting to reach Wallet (new, changed or deleted). */
  pending: z.number().int(),
  /** Expenses Wallet refused: the reason is on each one. */
  failed: z.number().int(),
  /** Last problem talking to Wallet, in Italian; null when the last attempt worked. */
  lastError: z.string().nullable(),
});
export type WalletStatus = z.infer<typeof walletStatusSchema>;

/** Where a QG expense stands with Wallet; null = not copied (option off, or older). */
export const expenseWalletStateSchema = z.enum(['pending', 'synced', 'failed']).nullable();
export type ExpenseWalletState = z.infer<typeof expenseWalletStateSchema>;
