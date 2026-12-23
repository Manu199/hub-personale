import { z } from 'zod';
import type { DrizzleDb } from '../../db/client';
import { getSetting, setSetting } from '../../modules/settings/repo';

const FX_KEY = 'market.fx';
const FX_URL = 'https://api.frankfurter.dev/v1/latest?base=EUR';
/** ECB reference rates change once a day; checking hourly is plenty. */
const REFRESH_MS = 60 * 60 * 1000;
/** After a failure the saved rates are used for this long before asking again. */
const RETRY_MS = 5 * 60 * 1000;

const ratesSchema = z.object({
  date: z.string(),
  fetchedAt: z.number(),
  rates: z.record(z.string(), z.number()),
});
export type FxRates = z.infer<typeof ratesSchema>;

/**
 * EUR exchange rates from the European Central Bank (via Frankfurter, no key needed). The last
 * rates are saved, so the portfolio still converts currencies when the service is unreachable.
 */
export class FxService {
  private inflight: Promise<FxRates | null> | null = null;
  private failedAt = -Infinity;

  constructor(
    private readonly db: DrizzleDb,
    private readonly fetchImpl: typeof fetch,
    private readonly now: () => number,
  ) {}

  private stored(): FxRates | null {
    return getSetting(this.db, FX_KEY, ratesSchema.nullable(), null);
  }

  /** Rates with EUR as base (rates.USD = dollars per euro). Null if never fetched. */
  async rates(): Promise<FxRates | null> {
    const stored = this.stored();
    if (stored && this.now() - stored.fetchedAt < REFRESH_MS) return stored;
    if (stored && this.now() - this.failedAt < RETRY_MS) return stored;
    this.inflight ??= this.fetchRates().finally(() => {
      this.inflight = null;
    });
    const fresh = await this.inflight;
    if (!fresh) this.failedAt = this.now();
    return fresh ?? stored;
  }

  private async fetchRates(): Promise<FxRates | null> {
    try {
      const response = await this.fetchImpl(FX_URL, { signal: AbortSignal.timeout(10_000) });
      if (!response.ok) return null;
      const data = (await response.json()) as { date?: string; rates?: Record<string, number> };
      if (!data.date || !data.rates) return null;
      const rates: FxRates = {
        date: data.date,
        fetchedAt: this.now(),
        rates: { ...data.rates, EUR: 1 },
      };
      setSetting(this.db, FX_KEY, rates, new Date(this.now()));
      return rates;
    } catch {
      return null;
    }
  }
}
