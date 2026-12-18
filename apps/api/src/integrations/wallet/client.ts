import { z } from 'zod';

/**
 * Wallet by BudgetBakers through its REST API (https://rest.budgetbakers.com/wallet/reference):
 * Bearer token (Premium), pages of at most 200 items with `nextOffset`, 300 requests an hour
 * per client (429 + Retry-After past it), 409 while Wallet copies the data after the first
 * token. Every failure becomes a WalletError with an Italian message; the token never leaves
 * the Authorization header (not in URLs, not in errors).
 */

export interface WalletConfig {
  /** "https://rest.budgetbakers.com/wallet" (no trailing slash). */
  url: string;
  token: string;
}

export type WalletErrorKind =
  /** Token refused, expired, or the account may not use the API (Premium, consent). */
  | 'auth'
  /** Too many requests: wait `retryAfterMs`. */
  | 'rate'
  /** Wallet is still copying the data after the first token. */
  | 'sync'
  /** No answer, timeout, 5xx, or an answer QG does not understand. */
  | 'offline';

export class WalletError extends Error {
  constructor(
    message: string,
    readonly kind: WalletErrorKind,
    readonly retryAfterMs: number | null = null,
  ) {
    super(message);
    this.name = 'WalletError';
  }
}

const TIMEOUT_MS = 20_000;
const PAGE_SIZE = 200;
/** 25 pages × 200 = 5000 items: far more than a month of records or a list of accounts. */
const MAX_PAGES = 25;
/** Write endpoints take at most this many items per request. */
export const CREATE_BATCH = 50;
export const PATCH_BATCH = 10;
export const DELETE_BATCH = 10;

const amountSchema = z.object({ value: z.number(), currencyCode: z.string().optional() });

const accountSchema = z.object({
  id: z.string(),
  name: z.string().default(''),
  accountType: z.string().default('General'),
  currencyCode: z.string().default(''),
  color: z.string().optional(),
  archived: z.boolean().default(false),
  excludeFromStats: z.boolean().default(false),
  balance: z
    .object({ currentBalance: z.number().optional(), currencyCode: z.string().optional() })
    .nullable()
    .optional(),
});

const categorySchema = z.object({
  id: z.string(),
  name: z.string().default(''),
  archived: z.boolean().default(false),
  enabled: z.boolean().default(true),
  group: z.object({ id: z.string().optional(), name: z.string().optional() }).optional(),
});

const recordSchema = z.object({
  id: z.string(),
  accountId: z.string().default(''),
  accountName: z.string().default(''),
  amount: amountSchema,
  convertedAmount: z
    .object({ value: z.number().optional(), currencyCode: z.string().optional() })
    .optional(),
  category: z
    .object({ name: z.string().optional(), color: z.string().optional() })
    .nullable()
    .optional(),
  note: z.string().default(''),
  counterParty: z.string().default(''),
  recordDate: z.string(),
  recordState: z.string().optional(),
  // Present (an object) on transfers between accounts, absent or null otherwise.
  transfer: z.unknown().optional(),
});

const writeResultSchema = z.object({
  results: z.array(
    z.object({
      inputIndex: z.number().int(),
      id: z.string().optional(),
      success: z.boolean(),
      error: z.string().optional(),
      errorType: z.string().optional(),
    }),
  ),
});

export interface WalletApiAccount {
  id: string;
  name: string;
  type: string;
  currency: string;
  /** In the account currency (decimal, as Wallet gives it). */
  balance: number;
  color: string | null;
  archived: boolean;
  excludeFromStats: boolean;
}

export interface WalletApiCategory {
  id: string;
  name: string;
  group: string;
}

export interface WalletApiRecord {
  id: string;
  accountId: string;
  accountName: string;
  /** Decimal, negative = expense. */
  amount: number;
  currency: string;
  /** In euro (convertTo=EUR); null when Wallet had no rate. */
  amountEur: number | null;
  category: string;
  categoryColor: string | null;
  note: string;
  counterParty: string;
  /** Epoch ms of `recordDate`. */
  recordedAt: number;
  transfer: boolean;
  void: boolean;
}

export interface NewWalletRecord {
  accountId: string;
  /** Decimal, negative = expense. */
  amount: number;
  categoryId?: string;
  note?: string;
  /** ISO instant. */
  recordDate: string;
}

export interface WalletRecordPatch {
  id: string;
  amount: number;
  /** null clears the category on the Wallet side. */
  categoryId: string | null;
  note: string;
  recordDate: string;
}

/** One outcome per item, in input order. */
export interface WalletWriteResult {
  ok: boolean;
  /** The Wallet record id (creates). */
  id: string | null;
  /** Why Wallet refused it. */
  error: string | null;
  /** True when retrying the same input cannot help (Wallet says the input is wrong). */
  permanent: boolean;
}

function color(value: string | undefined): string | null {
  return value && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : null;
}

export class WalletClient {
  constructor(
    private readonly config: WalletConfig,
    private readonly fetchFn: typeof fetch,
  ) {}

  private async request(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    query: [string, string][] = [],
    body?: unknown,
  ): Promise<unknown> {
    const url = new URL(`${this.config.url}${path}`);
    for (const [key, value] of query) url.searchParams.append(key, value);
    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method,
        headers: {
          Authorization: `Bearer ${this.config.token}`,
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new WalletError('Wallet non risponde.', 'offline');
    }
    if (response.status === 401) {
      throw new WalletError(
        'Wallet rifiuta il token: controlla WALLET_API_TOKEN (potrebbe essere scaduto o revocato).',
        'auth',
      );
    }
    if (response.status === 403) {
      const answer = (await response.json().catch(() => null)) as { code?: string } | null;
      throw new WalletError(
        answer?.code === 'API_CONSENT_REQUIRED'
          ? 'Wallet chiede di attivare l’accesso API nelle impostazioni dell’app web.'
          : 'Wallet non permette l’accesso API a questo account: serve l’abbonamento Premium.',
        'auth',
      );
    }
    if (response.status === 429) {
      const seconds = Number(response.headers.get('Retry-After'));
      throw new WalletError(
        'Troppe richieste a Wallet: QG riprova più tardi.',
        'rate',
        Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 5 * 60_000,
      );
    }
    if (response.status === 409) {
      const answer = (await response.json().catch(() => null)) as {
        retry_after_minutes?: number;
      } | null;
      const minutes = answer?.retry_after_minutes ?? 5;
      throw new WalletError(
        'Wallet sta ancora copiando i tuoi dati dopo la creazione del token: riprova tra qualche minuto.',
        'sync',
        minutes * 60_000,
      );
    }
    // Writes answer 207 (some items failed) and 400 (all failed) with per-item results.
    const isWrite = method !== 'GET';
    if (!response.ok && !(isWrite && (response.status === 207 || response.status === 400))) {
      throw new WalletError(`Wallet non risponde (errore ${String(response.status)}).`, 'offline');
    }
    try {
      return await response.json();
    } catch {
      throw new WalletError('Risposta di Wallet non riconosciuta.', 'offline');
    }
  }

  /** Follows `nextOffset` until the last page. */
  private async paged<T>(
    path: string,
    key: string,
    item: z.ZodType<T>,
    query: [string, string][] = [],
  ): Promise<T[]> {
    const items: T[] = [];
    let offset = 0;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const body = await this.request('GET', path, [
        ...query,
        ['limit', String(PAGE_SIZE)],
        ['offset', String(offset)],
      ]);
      const parsed = z.object({ nextOffset: z.number().int().optional() }).safeParse(body);
      const list = (body as Record<string, unknown> | null)?.[key];
      if (!parsed.success || !Array.isArray(list)) {
        throw new WalletError('Risposta di Wallet non riconosciuta.', 'offline');
      }
      for (const raw of list as unknown[]) {
        const one = item.safeParse(raw);
        // One odd item does not hide the rest.
        if (one.success) items.push(one.data);
      }
      const next = parsed.data.nextOffset;
      if (next === undefined || next <= offset) return items;
      offset = next;
    }
    return items;
  }

  async accounts(): Promise<WalletApiAccount[]> {
    const accounts = await this.paged('/v1/api/accounts', 'accounts', accountSchema);
    return accounts.map((account) => ({
      id: account.id,
      name: account.name,
      type: account.accountType,
      currency: (account.balance?.currencyCode ?? account.currencyCode).toUpperCase(),
      balance: account.balance?.currentBalance ?? 0,
      color: color(account.color),
      archived: account.archived,
      excludeFromStats: account.excludeFromStats,
    }));
  }

  async categories(): Promise<WalletApiCategory[]> {
    const categories = await this.paged('/v1/api/categories', 'categories', categorySchema);
    return categories
      .filter((category) => !category.archived && category.enabled)
      .map((category) => ({
        id: category.id,
        name: category.name,
        group: category.group?.name ?? '',
      }));
  }

  /** Records with `from <= recordDate < to` (ISO instants), amounts also in euro. */
  async records(from: string, to: string): Promise<WalletApiRecord[]> {
    const records = await this.paged('/v1/api/records', 'records', recordSchema, [
      ['recordDate', `gte.${from}`],
      ['recordDate', `lt.${to}`],
      ['convertTo', 'EUR'],
    ]);
    return records.flatMap((record) => {
      const recordedAt = Date.parse(record.recordDate);
      if (Number.isNaN(recordedAt)) return [];
      const currency = (record.amount.currencyCode ?? '').toUpperCase();
      const converted = record.convertedAmount;
      const amountEur =
        currency === 'EUR'
          ? record.amount.value
          : converted?.value !== undefined && converted.currencyCode?.toUpperCase() === 'EUR'
            ? converted.value
            : null;
      return [
        {
          id: record.id,
          accountId: record.accountId,
          accountName: record.accountName,
          amount: record.amount.value,
          currency,
          amountEur,
          category: record.category?.name ?? '',
          categoryColor: color(record.category?.color),
          note: record.note,
          counterParty: record.counterParty,
          recordedAt,
          transfer: record.transfer !== undefined && record.transfer !== null,
          void: record.recordState === 'void',
        },
      ];
    });
  }

  private results(body: unknown, count: number): WalletWriteResult[] {
    const parsed = writeResultSchema.safeParse(body);
    if (!parsed.success) throw new WalletError('Risposta di Wallet non riconosciuta.', 'offline');
    return Array.from({ length: count }, (_, index) => {
      const result = parsed.data.results.find((item) => item.inputIndex === index);
      if (!result) {
        return {
          ok: false,
          id: null,
          error: 'Wallet non ha risposto per questa voce.',
          permanent: false,
        };
      }
      return {
        ok: result.success,
        id: result.id ?? null,
        error: result.success ? null : (result.error ?? 'Rifiutata da Wallet.'),
        permanent: !result.success && result.errorType === 'client_error',
      };
    });
  }

  /** At most CREATE_BATCH records. */
  async createRecords(records: NewWalletRecord[]): Promise<WalletWriteResult[]> {
    const items = records.map(({ amount, note, ...record }) => ({
      ...record,
      amount: { value: amount },
      ...(note ? { note } : {}),
    }));
    const body = await this.request('POST', '/v1/api/records', [['returnData', 'false']], items);
    return this.results(body, records.length);
  }

  /** At most PATCH_BATCH records. */
  async updateRecords(patches: WalletRecordPatch[]): Promise<WalletWriteResult[]> {
    const items = patches.map(({ id, amount, categoryId, note, recordDate }) => {
      const clear = [
        ...(categoryId === null ? ['categoryId'] : []),
        ...(note === '' ? ['note'] : []),
      ];
      return {
        id,
        amount: { value: amount },
        recordDate,
        ...(categoryId === null ? {} : { categoryId }),
        ...(note === '' ? {} : { note }),
        ...(clear.length > 0 ? { $clear: clear } : {}),
      };
    });
    const body = await this.request('PATCH', '/v1/api/records', [['returnData', 'false']], items);
    return this.results(body, patches.length);
  }

  /** At most DELETE_BATCH ids. */
  async deleteRecords(ids: string[]): Promise<WalletWriteResult[]> {
    const body = await this.request('DELETE', '/v1/api/records', [], { ids });
    return this.results(body, ids.length);
  }
}
