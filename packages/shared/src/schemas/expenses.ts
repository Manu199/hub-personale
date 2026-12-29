import { z } from 'zod';
import { EXPENSE_AMOUNT_MAX_CENTS } from '../expenses/amount';
import { expenseWalletStateSchema } from './wallet';

/** Suggested categories; any other name typed in the form is kept as it is. */
export const DEFAULT_EXPENSE_CATEGORIES = [
  'Cibo',
  'Trasporti',
  'Casa',
  'Svago',
  'Salute',
  'Scuola',
  'Abbonamenti',
  'Regali',
  'Altro',
] as const;
export const FALLBACK_EXPENSE_CATEGORY = 'Altro';

export const EXPENSE_CATEGORY_MAX = 30;
export const EXPENSE_NOTE_MAX = 200;
/** How many months the trend on the summary covers (the current one included). */
export const EXPENSE_TREND_MONTHS = 6;

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export const expenseInputSchema = z.object({
  amountCents: z
    .number({ error: 'Scrivi un importo.' })
    .int({ error: 'Importo non valido.' })
    .min(1, { error: 'L’importo deve essere maggiore di zero.' })
    .max(EXPENSE_AMOUNT_MAX_CENTS, { error: 'Importo troppo alto.' }),
  category: z
    .string()
    .trim()
    .min(1, { error: 'Scegli una categoria.' })
    .max(EXPENSE_CATEGORY_MAX, { error: 'Nome della categoria troppo lungo.' }),
  note: z.string().trim().max(EXPENSE_NOTE_MAX, { error: 'Nota troppo lunga.' }).default(''),
  date: z.string().regex(DATE_REGEX, { error: 'Data non valida.' }),
});
export type ExpenseInput = z.input<typeof expenseInputSchema>;

export const expenseSchema = z.object({
  id: z.number().int(),
  amountCents: z.number().int(),
  category: z.string(),
  note: z.string(),
  date: z.string(),
  createdAt: z.iso.datetime(),
  /** Copy in Wallet (see walletSyncSettingsSchema); null when not copied. */
  walletState: expenseWalletStateSchema,
  /** Why Wallet refused it (only when walletState is "failed"). */
  walletError: z.string().nullable(),
});
export type Expense = z.infer<typeof expenseSchema>;

export const expenseMonthQuerySchema = z.object({
  month: z.string().regex(MONTH_REGEX, { error: 'Mese non valido.' }).optional(),
});

export const expenseMonthSchema = z.object({
  /** "2026-12". */
  month: z.string(),
  expenses: z.array(expenseSchema),
  totalCents: z.number().int(),
  previousTotalCents: z.number().int(),
  /**
   * The previous month up to the same day while this month is still going, whole otherwise: the
   * fair term of comparison, also used by `byCategory`.
   */
  previousPeriodCents: z.number().int(),
  byCategory: z.array(
    z.object({
      category: z.string(),
      totalCents: z.number().int(),
      previousCents: z.number().int(),
      count: z.number().int(),
    }),
  ),
  /** The last months up to this one, oldest first. */
  trend: z.array(z.object({ month: z.string(), totalCents: z.number().int() })),
  /** Defaults plus every category already used, for the form. */
  categories: z.array(z.string()),
});
export type ExpenseMonth = z.infer<typeof expenseMonthSchema>;
