/**
 * Wallet by BudgetBakers for tests and the preview: the REST API endpoints QG uses
 * (accounts, categories, records with date filters and pages, create/patch/delete with the
 * per-item result envelope), the Bearer token check, and switches for the failures QG handles
 * (offline, 429 with Retry-After, 409 while the first copy runs, token refused).
 */

export const FAKE_WALLET = {
  url: 'http://wallet.test/wallet',
  token: 'wallet-test-token-0123456789',
} as const;

export interface FakeWalletAccount {
  id: string;
  name: string;
  accountType: string;
  currencyCode: string;
  color: string;
  archived: boolean;
  excludeFromStats: boolean;
  initial: number;
}

export interface FakeWalletCategory {
  id: string;
  name: string;
  color: string;
  group: string;
}

export interface FakeWalletRecord {
  id: string;
  accountId: string;
  amount: number;
  categoryId: string | null;
  note: string;
  counterParty: string;
  recordDate: string;
  transfer: boolean;
  source: string;
}

/** Fixed rates for convertTo=EUR (units of the currency per euro). */
const RATES: Record<string, number> = { EUR: 1, USD: 1.08, CHF: 0.94 };

export class FakeWallet {
  offline = false;
  /** Answer every request with this status (401, 403, 409, 429…), 0 = normal. */
  failWith = 0;
  /** Create/patch fails for this note (client_error), to test refused expenses. */
  refuseNote = 'RIFIUTA';
  /** Every request, as "METHOD /path?query". */
  readonly calls: string[] = [];
  private next = 1;

  readonly accounts: FakeWalletAccount[] = [
    {
      id: 'acc-conto',
      name: 'Conto corrente',
      accountType: 'CurrentAccount',
      currencyCode: 'EUR',
      color: '#1E88E5',
      archived: false,
      excludeFromStats: false,
      initial: 1000,
    },
    {
      id: 'acc-contanti',
      name: 'Contanti',
      accountType: 'Cash',
      currencyCode: 'EUR',
      color: '#43A047',
      archived: false,
      excludeFromStats: false,
      initial: 80,
    },
    {
      id: 'acc-usd',
      name: 'Carta in dollari',
      accountType: 'General',
      currencyCode: 'USD',
      color: '#8E24AA',
      archived: false,
      excludeFromStats: false,
      initial: 108,
    },
    {
      id: 'acc-vecchio',
      name: 'Vecchio conto',
      accountType: 'General',
      currencyCode: 'EUR',
      color: '#757575',
      archived: true,
      excludeFromStats: false,
      initial: 0,
    },
  ];

  readonly categories: FakeWalletCategory[] = [
    { id: 'cat-spesa', name: 'Spesa alimentare', color: '#FF7043', group: 'Cibo e bevande' },
    { id: 'cat-bar', name: 'Bar, caffè', color: '#FFA726', group: 'Cibo e bevande' },
    { id: 'cat-trasporti', name: 'Trasporti pubblici', color: '#29B6F6', group: 'Trasporti' },
    { id: 'cat-stipendio', name: 'Stipendio', color: '#66BB6A', group: 'Entrate' },
  ];

  readonly records: FakeWalletRecord[] = [];

  /** Adds a record made in the Wallet app; `date` is "2026-12-04" (stored at 10:00 UTC). */
  add(record: Partial<FakeWalletRecord> & { amount: number; date: string }): FakeWalletRecord {
    const { date, ...rest } = record;
    const full: FakeWalletRecord = {
      id: `rec-${String(this.next++)}`,
      accountId: 'acc-conto',
      categoryId: null,
      note: '',
      counterParty: '',
      transfer: false,
      source: 'android',
      ...rest,
      recordDate: `${date}T10:00:00.000Z`,
    };
    this.records.push(full);
    return full;
  }

  private balance(account: FakeWalletAccount): number {
    return this.records
      .filter((record) => record.accountId === account.id)
      .reduce((total, record) => total + record.amount, account.initial);
  }

  private recordJson(record: FakeWalletRecord) {
    const account = this.accounts.find((item) => item.id === record.accountId);
    const category = this.categories.find((item) => item.id === record.categoryId);
    const currency = account?.currencyCode ?? 'EUR';
    return {
      id: record.id,
      accountId: record.accountId,
      accountName: account?.name ?? '',
      amount: { value: record.amount, currencyCode: currency },
      convertedAmount: {
        value: Math.round((record.amount / (RATES[currency] ?? 1)) * 100) / 100,
        currencyCode: 'EUR',
      },
      category: category ? { id: category.id, name: category.name, color: category.color } : null,
      note: record.note,
      counterParty: record.counterParty,
      recordDate: record.recordDate,
      recordState: 'cleared',
      recordType: record.amount < 0 ? 'expense' : 'income',
      source: record.source,
      ...(record.transfer ? { transfer: { transferId: `t-${record.id}` } } : {}),
    };
  }

  private page(items: unknown[], url: URL, key: string): Response {
    const limit = Math.min(Number(url.searchParams.get('limit') ?? 30), 200);
    const offset = Number(url.searchParams.get('offset') ?? 0);
    const slice = items.slice(offset, offset + limit);
    return Response.json({
      [key]: slice,
      limit,
      offset,
      ...(offset + limit < items.length ? { nextOffset: offset + limit } : {}),
    });
  }

  private results(
    items: unknown[],
    handle: (item: unknown) => { id?: string; error?: string },
  ): Response {
    const results = items.map((item, inputIndex) => {
      const outcome = handle(item);
      return outcome.error
        ? { inputIndex, success: false, error: outcome.error, errorType: 'client_error' }
        : { inputIndex, success: true, id: outcome.id };
    });
    const ok = results.filter((result) => result.success).length;
    return Response.json(
      { summary: { total: results.length, succeeded: ok }, results },
      { status: ok === results.length ? 200 : ok === 0 ? 400 : 207 },
    );
  }

  fetch = (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    if (this.offline) throw new TypeError('fetch failed');
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    );
    const method = init?.method ?? 'GET';
    this.calls.push(`${method} ${url.pathname}${url.search}`);
    const auth = new Headers(init?.headers).get('Authorization');
    if (auth !== `Bearer ${FAKE_WALLET.token}`) {
      return Response.json({ error: 'invalid token' }, { status: 401 });
    }
    if (this.failWith === 429) {
      return Response.json(
        { error: 'rate limit' },
        { status: 429, headers: { 'Retry-After': '60' } },
      );
    }
    if (this.failWith === 409) {
      return Response.json(
        { error: 'init_sync_in_progress', retry_after_minutes: 5 },
        { status: 409 },
      );
    }
    if (this.failWith !== 0) return Response.json({ error: 'failure' }, { status: this.failWith });

    const path = url.pathname.replace(/^\/wallet/, '');
    const raw = init?.body;
    const body = () =>
      JSON.parse(
        typeof raw === 'string'
          ? raw
          : raw instanceof Uint8Array
            ? new TextDecoder().decode(raw)
            : 'null',
      ) as unknown;

    if (method === 'GET' && path === '/v1/api/accounts') {
      return this.page(
        this.accounts.map((account) => ({
          id: account.id,
          name: account.name,
          accountType: account.accountType,
          currencyCode: account.currencyCode,
          color: account.color,
          archived: account.archived,
          excludeFromStats: account.excludeFromStats,
          balance: { currentBalance: this.balance(account), currencyCode: account.currencyCode },
        })),
        url,
        'accounts',
      );
    }
    if (method === 'GET' && path === '/v1/api/categories') {
      return this.page(
        this.categories.map((category) => ({
          id: category.id,
          name: category.name,
          color: category.color,
          archived: false,
          enabled: true,
          group: { id: category.group, name: category.group },
        })),
        url,
        'categories',
      );
    }
    if (method === 'GET' && path === '/v1/api/records') {
      const filters = url.searchParams.getAll('recordDate');
      const matching = this.records.filter((record) =>
        filters.every((filter) => {
          const [op, value = ''] = filter.split(/\.(.*)/s);
          if (op === 'gte') return record.recordDate >= value;
          if (op === 'lt') return record.recordDate < value;
          return true;
        }),
      );
      matching.sort((a, b) => b.recordDate.localeCompare(a.recordDate));
      return this.page(
        matching.map((record) => this.recordJson(record)),
        url,
        'records',
      );
    }
    if (method === 'POST' && path === '/v1/api/records') {
      return this.results(body() as unknown[], (raw) => {
        const item = raw as {
          accountId: string;
          amount: { value: number };
          categoryId?: string;
          note?: string;
          recordDate: string;
        };
        if (!this.accounts.some((account) => account.id === item.accountId)) {
          return { error: 'Account not found' };
        }
        if (item.note?.includes(this.refuseNote)) return { error: 'Refused by the fake' };
        const record: FakeWalletRecord = {
          id: `rec-${String(this.next++)}`,
          accountId: item.accountId,
          amount: item.amount.value,
          categoryId: item.categoryId ?? null,
          note: item.note ?? '',
          counterParty: '',
          recordDate: item.recordDate,
          transfer: false,
          source: 'rest',
        };
        this.records.push(record);
        return { id: record.id };
      });
    }
    if (method === 'PATCH' && path === '/v1/api/records') {
      return this.results(body() as unknown[], (raw) => {
        const item = raw as {
          id: string;
          amount?: { value: number };
          categoryId?: string;
          note?: string;
          recordDate?: string;
          $clear?: string[];
        };
        const record = this.records.find((candidate) => candidate.id === item.id);
        if (!record) return { error: 'Record not found' };
        if (item.note?.includes(this.refuseNote)) return { error: 'Refused by the fake' };
        if (item.amount) record.amount = item.amount.value;
        if (item.categoryId !== undefined) record.categoryId = item.categoryId;
        if (item.$clear?.includes('categoryId')) record.categoryId = null;
        if (item.note !== undefined) record.note = item.note;
        if (item.recordDate) record.recordDate = item.recordDate;
        return { id: record.id };
      });
    }
    if (method === 'DELETE' && path === '/v1/api/records') {
      const { ids } = body() as { ids: string[] };
      return this.results(ids, (raw) => {
        const index = this.records.findIndex((record) => record.id === raw);
        if (index === -1) return { error: 'Record not found' };
        this.records.splice(index, 1);
        return { id: String(raw) };
      });
    }
    return Response.json({ error: 'not found' }, { status: 404 });
  }) as typeof fetch;
}
