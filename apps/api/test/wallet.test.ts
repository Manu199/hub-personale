import { afterEach, describe, expect, it } from 'vitest';
import {
  apiErrorSchema,
  expenseSchema,
  expenseMonthSchema,
  walletCategorySchema,
  walletMonthSchema,
  walletOverviewSchema,
  walletStatusSchema,
  walletSummarySchema,
} from '@qg/shared';
import { CSRF, createTestApp, login, type TestAppOptions, type TestContext } from './helpers';

const contexts: TestContext[] = [];
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.close();
});

/** 15 December 2026, 11:00 in Italy. */
const MID_DECEMBER = Date.UTC(2026, 11, 15, 10, 0, 0);

async function setup(options: TestAppOptions = {}) {
  const ctx = await createTestApp({ withWallet: true, clockStart: MID_DECEMBER, ...options });
  contexts.push(ctx);
  const cookies = await login(ctx.app, { remember: true });
  const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
    ctx.app.inject({
      method,
      url,
      cookies,
      headers: method === 'GET' ? {} : CSRF,
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
  // ECB rates for the account in dollars.
  ctx.http.json('api.frankfurter.dev', { date: '2026-12-14', rates: { USD: 1.08 } });
  return { ctx, wallet: ctx.http.wallet, call };
}

describe('Wallet: reading', () => {
  it('says when the token is missing', async () => {
    const { call } = await setup({ withWallet: false });
    const status = walletStatusSchema.parse((await call('GET', '/api/wallet/status')).json());
    expect(status.configured).toBe(false);
    const response = await call('GET', '/api/wallet/overview');
    expect(response.statusCode).toBe(503);
    expect(apiErrorSchema.parse(response.json()).error.code).toBe('WALLET_NOT_CONFIGURED');
  });

  it('lists the accounts with balances in euro, and reuses the answer for 10 minutes', async () => {
    const { ctx, wallet, call } = await setup();
    wallet.add({ amount: -20.5, date: '2026-12-10' });
    const overview = walletOverviewSchema.parse((await call('GET', '/api/wallet/overview')).json());
    expect(overview.accounts.map((account) => account.name)).toEqual([
      'Conto corrente',
      'Contanti',
      'Carta in dollari',
    ]);
    const [conto, , usd] = overview.accounts;
    expect(conto).toMatchObject({ balanceCents: 97950, balanceEurCents: 97950, currency: 'EUR' });
    expect(usd).toMatchObject({ balanceCents: 10800, balanceEurCents: 10000, currency: 'USD' });
    expect(overview.totalEurCents).toBe(97950 + 8000 + 10000);
    expect(overview.stale).toBe(false);

    const calls = wallet.calls.length;
    await call('GET', '/api/wallet/overview');
    expect(wallet.calls.length).toBe(calls);
    ctx.clock.advance(11 * 60_000);
    await call('GET', '/api/wallet/overview');
    expect(wallet.calls.length).toBe(calls + 1);
    await call('GET', '/api/wallet/overview?refresh=1');
    expect(wallet.calls.length).toBe(calls + 2);
    // The token travels only in the header.
    expect(wallet.calls.join(' ')).not.toContain('wallet-test-token');
  });

  it('sums a month by category against the month before, transfers aside', async () => {
    const { wallet, call } = await setup();
    wallet.add({ amount: -30, date: '2026-12-03', categoryId: 'cat-spesa', note: 'Supermercato' });
    wallet.add({ amount: -2.4, date: '2026-12-05', categoryId: 'cat-bar' });
    wallet.add({ amount: 1500, date: '2026-12-01', categoryId: 'cat-stipendio' });
    wallet.add({ amount: -200, date: '2026-12-02', transfer: true });
    wallet.add({ amount: -10.8, date: '2026-12-06', accountId: 'acc-usd' });
    wallet.add({ amount: -50, date: '2026-11-20', categoryId: 'cat-trasporti' });
    wallet.add({ amount: -12, date: '2026-11-21', categoryId: 'cat-spesa' });

    const month = walletMonthSchema.parse((await call('GET', '/api/wallet/months/2026-12')).json());
    expect(month.records).toHaveLength(5);
    expect(month.records[0]?.date).toBe('2026-12-06');
    expect(month.expenseCents).toBe(3000 + 240 + 1000);
    expect(month.incomeCents).toBe(150000);
    expect(month.previousExpenseCents).toBe(6200);
    expect(month.byCategory).toEqual([
      {
        category: 'Spesa alimentare',
        color: '#ff7043',
        totalCents: 3000,
        previousCents: 1200,
        count: 1,
      },
      { category: 'Senza categoria', color: null, totalCents: 1000, previousCents: 0, count: 1 },
      { category: 'Bar, caffè', color: '#ffa726', totalCents: 240, previousCents: 0, count: 1 },
      {
        category: 'Trasporti pubblici',
        color: '#29b6f6',
        totalCents: 0,
        previousCents: 5000,
        count: 0,
      },
    ]);
    const transfer = month.records.find((record) => record.transfer);
    expect(transfer?.amountCents).toBe(-20000);
  });

  it('reads every page of a busy month', async () => {
    const { wallet, call } = await setup();
    for (let i = 0; i < 230; i += 1) wallet.add({ amount: -1, date: '2026-12-04' });
    const month = walletMonthSchema.parse((await call('GET', '/api/wallet/months/2026-12')).json());
    expect(month.records).toHaveLength(230);
    expect(month.expenseCents).toBe(23000);
  });

  it('compares the Home box with last month up to the same day', async () => {
    const { wallet, call } = await setup();
    wallet.add({ amount: -40, date: '2026-12-02' });
    wallet.add({ amount: -15, date: '2026-11-10' });
    wallet.add({ amount: -99, date: '2026-11-28' });
    const summary = walletSummarySchema.parse((await call('GET', '/api/wallet/summary')).json());
    expect(summary).toMatchObject({
      month: '2026-12',
      expenseCents: 4000,
      previousToDateCents: 1500,
    });
    expect(summary.accounts).toHaveLength(3);
  });

  it('serves the last copy when Wallet is down, and explains a refused token', async () => {
    const { ctx, wallet, call } = await setup();
    await call('GET', '/api/wallet/overview');
    wallet.offline = true;
    ctx.clock.advance(11 * 60_000);
    const stale = walletOverviewSchema.parse((await call('GET', '/api/wallet/overview')).json());
    expect(stale.stale).toBe(true);

    const missing = await call('GET', '/api/wallet/months/2026-12');
    expect(missing.statusCode).toBe(502);
    expect(apiErrorSchema.parse(missing.json()).error.code).toBe('WALLET_OFFLINE');

    wallet.offline = false;
    wallet.failWith = 401;
    const refused = await call('GET', '/api/wallet/months/2026-12');
    expect(apiErrorSchema.parse(refused.json()).error.message).toContain('WALLET_API_TOKEN');
    const status = walletStatusSchema.parse((await call('GET', '/api/wallet/status')).json());
    expect(status.lastError).toContain('WALLET_API_TOKEN');
  });

  it('lists the categories by group', async () => {
    const { call } = await setup();
    const response = await call('GET', '/api/wallet/categories');
    const categories = response.json<unknown[]>().map((item) => walletCategorySchema.parse(item));
    expect(categories.map((category) => category.name)).toEqual([
      'Bar, caffè',
      'Spesa alimentare',
      'Stipendio',
      'Trasporti pubblici',
    ]);
  });
});

describe('Wallet: copy QG expenses', () => {
  async function withCopy() {
    const context = await setup();
    const saved = await context.call('PUT', '/api/wallet/sync', {
      enabled: true,
      accountId: 'acc-conto',
      categoryMap: { cibo: 'cat-spesa', Trasporti: 'cat-trasporti' },
    });
    expect(saved.statusCode).toBe(200);
    return context;
  }

  const addExpense = async (
    call: Awaited<ReturnType<typeof setup>>['call'],
    body: { amountCents: number; category: string; note?: string; date?: string },
  ) =>
    expenseSchema.parse(
      (await call('POST', '/api/expenses', { note: '', date: '2026-12-15', ...body })).json(),
    );

  it('refuses an account that is not in euro, or none', async () => {
    const { call } = await setup();
    const usd = await call('PUT', '/api/wallet/sync', {
      enabled: true,
      accountId: 'acc-usd',
      categoryMap: {},
    });
    expect(usd.statusCode).toBe(400);
    expect(apiErrorSchema.parse(usd.json()).error.message).toContain('euro');
    const none = await call('PUT', '/api/wallet/sync', {
      enabled: true,
      accountId: null,
      categoryMap: {},
    });
    expect(none.statusCode).toBe(400);
  });

  it('leaves expenses alone while the copy is off', async () => {
    const { ctx, wallet, call } = await setup();
    const expense = await addExpense(call, { amountCents: 450, category: 'Cibo' });
    expect(expense.walletState).toBeNull();
    await ctx.app.qg.wallet.push();
    expect(wallet.records).toHaveLength(0);
  });

  it('creates, updates and deletes the Wallet record with the expense', async () => {
    const { ctx, wallet, call } = await withCopy();
    await call('GET', '/api/wallet/overview');
    const expense = await addExpense(call, { amountCents: 450, category: 'Cibo', note: 'pizza' });
    expect(expense.walletState).toBe('pending');
    await ctx.app.qg.wallet.push();

    expect(wallet.records).toHaveLength(1);
    const record = wallet.records[0];
    expect(record).toMatchObject({
      accountId: 'acc-conto',
      amount: -4.5,
      categoryId: 'cat-spesa',
      note: 'pizza',
      source: 'rest',
      // Midday in Italy.
      recordDate: '2026-12-15T11:00:00.000Z',
    });
    const month = expenseMonthSchema.parse((await call('GET', '/api/expenses')).json());
    expect(month.expenses[0]?.walletState).toBe('synced');
    // The balance shown right after includes the new record.
    const overview = walletOverviewSchema.parse((await call('GET', '/api/wallet/overview')).json());
    expect(overview.accounts[0]?.balanceCents).toBe(100000 - 450);

    // The Wallet tab marks it as coming from QG.
    const walletMonth = walletMonthSchema.parse(
      (await call('GET', '/api/wallet/months/2026-12')).json(),
    );
    expect(walletMonth.records.find((item) => item.id === record?.id)?.fromQg).toBe(true);

    const updated = expenseSchema.parse(
      (
        await call('PUT', `/api/expenses/${String(expense.id)}`, {
          amountCents: 1290,
          category: 'Svago',
          note: 'cinema',
          date: '2026-12-14',
        })
      ).json(),
    );
    expect(updated.walletState).toBe('pending');
    await ctx.app.qg.wallet.push();
    // No Wallet category for «Svago»: it is cleared and the QG one goes in the note.
    expect(wallet.records[0]).toMatchObject({
      amount: -12.9,
      categoryId: null,
      note: 'Svago · cinema',
      recordDate: '2026-12-14T11:00:00.000Z',
    });

    await call('DELETE', `/api/expenses/${String(expense.id)}`);
    expect(walletStatusSchema.parse((await call('GET', '/api/wallet/status')).json()).pending).toBe(
      1,
    );
    await ctx.app.qg.wallet.push();
    expect(wallet.records).toHaveLength(0);
    expect(walletStatusSchema.parse((await call('GET', '/api/wallet/status')).json()).pending).toBe(
      0,
    );
  });

  it('keeps refused expenses aside with the reason, and retries them on request', async () => {
    const { ctx, wallet, call } = await withCopy();
    await addExpense(call, { amountCents: 100, category: 'Altro', note: 'RIFIUTA' });
    await ctx.app.qg.wallet.push();
    const month = expenseMonthSchema.parse((await call('GET', '/api/expenses')).json());
    expect(month.expenses[0]).toMatchObject({
      walletState: 'failed',
      walletError: 'Refused by the fake',
    });
    expect(walletStatusSchema.parse((await call('GET', '/api/wallet/status')).json()).failed).toBe(
      1,
    );

    wallet.refuseNote = 'nessuna';
    const retried = walletStatusSchema.parse((await call('POST', '/api/wallet/sync/retry')).json());
    expect(retried).toMatchObject({ failed: 0, pending: 0 });
    expect(wallet.records).toHaveLength(1);
  });

  it('waits when Wallet asks to slow down, then sends what is pending', async () => {
    const { ctx, wallet, call } = await withCopy();
    wallet.failWith = 429;
    await addExpense(call, { amountCents: 300, category: 'Trasporti' });
    await ctx.app.qg.wallet.push();
    expect(wallet.records).toHaveLength(0);
    const status = walletStatusSchema.parse((await call('GET', '/api/wallet/status')).json());
    expect(status).toMatchObject({ pending: 1 });
    expect(status.lastError).toContain('Troppe richieste');

    wallet.failWith = 0;
    const calls = wallet.calls.length;
    await ctx.app.qg.wallet.push();
    // Still inside Retry-After (60 s): nothing is sent.
    expect(wallet.calls.length).toBe(calls);
    ctx.clock.advance(61_000);
    await ctx.app.qg.wallet.push();
    expect(wallet.records[0]).toMatchObject({ amount: -3, categoryId: 'cat-trasporti' });
  });

  it('does not create an expense twice when the answer of Wallet gets lost', async () => {
    const { ctx, wallet, call } = await withCopy();
    // The same expense, already copied: it must not be mistaken for the lost one.
    await addExpense(call, { amountCents: 120, category: 'Cibo', note: 'caffè' });
    await ctx.app.qg.wallet.push();
    const answer = wallet.fetch;
    const loseAnswers = () => {
      wallet.fetch = async (input: string | URL | Request, init?: RequestInit) => {
        const response = await answer(input, init);
        if (init?.method === 'POST') throw new TypeError('timeout');
        return response;
      };
    };

    loseAnswers();
    await addExpense(call, { amountCents: 120, category: 'Cibo', note: 'caffè' });
    await ctx.app.qg.wallet.push();
    wallet.fetch = answer;
    await ctx.app.qg.wallet.push();
    await ctx.app.qg.wallet.push();
    expect(wallet.records).toHaveLength(2);
    const { expenses } = expenseMonthSchema.parse((await call('GET', '/api/expenses')).json());
    expect(expenses.map((expense) => expense.walletState)).toEqual(['synced', 'synced']);

    // Changed in QG before the next round: the record Wallet created is updated.
    loseAnswers();
    const edited = await addExpense(call, { amountCents: 500, category: 'Cibo', note: 'pizza' });
    await ctx.app.qg.wallet.push();
    wallet.fetch = answer;
    ctx.clock.advance(1000);
    await call('PUT', `/api/expenses/${String(edited.id)}`, {
      amountCents: 650,
      category: 'Cibo',
      note: 'pizza',
      date: '2026-12-15',
    });
    await ctx.app.qg.wallet.push();
    expect(wallet.records.map((record) => record.amount)).toEqual([-1.2, -1.2, -6.5]);
  });

  it('sends an expense again when the request never reached Wallet', async () => {
    const { ctx, wallet, call } = await withCopy();
    wallet.offline = true;
    await addExpense(call, { amountCents: 800, category: 'Cibo' });
    await ctx.app.qg.wallet.push();
    wallet.offline = false;
    await ctx.app.qg.wallet.push();
    expect(wallet.records).toHaveLength(1);
  });

  it('does not send the expenses again after a restart', async () => {
    const { ctx, wallet, call } = await withCopy();
    await addExpense(call, { amountCents: 700, category: 'Cibo' });
    await ctx.app.qg.wallet.push();
    await ctx.app.qg.wallet.push();
    expect(wallet.records).toHaveLength(1);
  });
});
