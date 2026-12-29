import { z } from 'zod';
import {
  addDays,
  weekStart,
  workPay,
  type WorkMonth,
  type WorkStatus,
  type WorkSummary,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { WorkHoursError, type WorkHoursClient } from '../../integrations/work-hours/client';
import { AppError } from '../../lib/errors';
import { localDateOf } from '../../lib/time';
import { getSetting, setSetting } from '../settings/repo';

/** A month is asked to Google again after this long (the «Aggiorna» button skips it). */
const CACHE_MS = 15 * 60_000;
const SAVED_KEY = (month: string) => `work.month.${month}`;

const savedMonthSchema = z.object({
  exists: z.boolean(),
  monthMinutes: z.number().int().nullable(),
  days: z.array(
    z.object({
      date: z.string(),
      start: z.string().nullable(),
      end: z.string().nullable(),
      minutes: z.number().int().nullable(),
    }),
  ),
  totals: z.array(z.object({ cell: z.string(), label: z.string(), value: z.string() })),
  fetchedAt: z.number(),
});
type SavedMonth = z.infer<typeof savedMonthSchema>;

export interface WorkDeps {
  database: DatabaseHandle;
  client: WorkHoursClient | null;
  now: () => number;
}

/**
 * Work hours from the «Work hours» sheet: QG shows what the sheet computes and never writes.
 * Every month read is saved, so when Google does not answer the last copy is served as stale.
 */
export class WorkService {
  private readonly pending = new Map<string, Promise<WorkMonth>>();

  constructor(private readonly deps: WorkDeps) {}

  status(): WorkStatus {
    return { configured: this.deps.client !== null, years: this.deps.client?.years() ?? [] };
  }

  private requireClient(): WorkHoursClient {
    if (!this.deps.client) {
      throw new AppError(
        503,
        'WORK_NOT_CONFIGURED',
        'Il foglio delle ore non è collegato: imposta WORK_HOURS_URL, WORK_HOURS_SECRET e WORK_HOURS_DOCUMENTS nel .env.',
      );
    }
    return this.deps.client;
  }

  /** `month` is "2026-12". `refresh` asks Google even if the saved copy is recent. */
  async month(month: string, refresh = false): Promise<WorkMonth> {
    const client = this.requireClient();
    const saved = getSetting(
      this.deps.database.db,
      SAVED_KEY(month),
      savedMonthSchema.nullable(),
      null,
    );
    if (!refresh && saved && this.deps.now() - saved.fetchedAt < CACHE_MS) {
      return this.toMonth(client, month, saved, false);
    }
    let pending = this.pending.get(month);
    if (!pending) {
      pending = this.load(client, month, saved).finally(() => {
        this.pending.delete(month);
      });
      this.pending.set(month, pending);
    }
    return pending;
  }

  private async load(
    client: WorkHoursClient,
    month: string,
    saved: SavedMonth | null,
  ): Promise<WorkMonth> {
    const [year, monthNumber] = month.split('-').map(Number) as [number, number];
    if (!client.documentId(year)) {
      throw new AppError(
        404,
        'NOT_FOUND',
        `Manca il documento del ${String(year)} in WORK_HOURS_DOCUMENTS (nel .env di QG).`,
      );
    }
    try {
      const sheet = await client.month(year, monthNumber);
      const fresh: SavedMonth = { ...sheet, fetchedAt: this.deps.now() };
      setSetting(this.deps.database.db, SAVED_KEY(month), fresh, new Date(this.deps.now()));
      return this.toMonth(client, month, fresh, false);
    } catch (error) {
      if (!(error instanceof WorkHoursError)) throw error;
      if (saved) return this.toMonth(client, month, saved, true);
      throw new AppError(502, 'WORK_OFFLINE', error.message);
    }
  }

  private toMonth(
    client: WorkHoursClient,
    month: string,
    saved: SavedMonth,
    stale: boolean,
  ): WorkMonth {
    const worked = saved.days.filter((day) => day.minutes !== null && day.minutes > 0);
    const sum = worked.reduce((total, day) => total + (day.minutes ?? 0), 0);
    const totalMinutes = saved.monthMinutes ?? sum;
    return {
      month,
      exists: saved.exists,
      days: saved.days,
      totalMinutes,
      daysWorked: worked.length,
      totals: saved.totals,
      pay: workPay({ month, totalMinutes, days: saved.days, totals: saved.totals }),
      sheetUrl: client.sheetUrl(Number(month.slice(0, 4))) ?? '',
      fetchedAt: new Date(saved.fetchedAt).toISOString(),
      stale,
    };
  }

  /** The Home box and the morning summary: this month, yesterday and last month so far. */
  async summary(): Promise<WorkSummary> {
    const client = this.requireClient();
    const today = localDateOf(this.deps.now());
    const yesterday = addDays(today, -1);
    const thisMonth = today.slice(0, 7);
    const previousMonth = addDays(`${thisMonth}-01`, -1).slice(0, 7);
    const optional = async (month: string) => {
      if (!client.documentId(Number(month.slice(0, 4)))) return null;
      try {
        return await this.month(month);
      } catch (error) {
        if (error instanceof AppError) return null;
        throw error;
      }
    };
    const current = await this.month(thisMonth);
    const previous = await optional(previousMonth);
    const yesterdayMonth = yesterday.startsWith(thisMonth) ? current : previous;
    const yesterdayMinutes =
      yesterdayMonth?.days.find((day) => day.date === yesterday)?.minutes ?? null;
    const dayOfMonth = Number(today.slice(8, 10));
    const previousToDate = previous
      ? previous.days
          .filter((day) => Number(day.date.slice(8, 10)) <= dayOfMonth)
          .reduce((total, day) => total + (day.minutes ?? 0), 0)
      : null;
    // Monday to Sunday; a week never reaches back further than the previous month.
    const monday = weekStart(today);
    const minutesOn = (date: string) => {
      const source = date.startsWith(thisMonth) ? current : previous;
      return source?.days.find((day) => day.date === date)?.minutes ?? 0;
    };
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = addDays(monday, index);
      return { date, minutes: minutesOn(date), previousMinutes: minutesOn(addDays(date, -7)) };
    });
    const soFar = days.filter((day) => day.date <= today);
    const lastWeekKnown = previous !== null || addDays(monday, -7).startsWith(thisMonth);
    return {
      month: thisMonth,
      totalMinutes: current.totalMinutes,
      daysWorked: current.daysWorked,
      yesterday: {
        date: yesterday,
        minutes: yesterdayMinutes && yesterdayMinutes > 0 ? yesterdayMinutes : null,
      },
      previousToDateMinutes: previousToDate,
      week: {
        minutes: soFar.reduce((total, day) => total + day.minutes, 0),
        previousToDateMinutes: lastWeekKnown
          ? soFar.reduce((total, day) => total + day.previousMinutes, 0)
          : null,
        days,
      },
      sheetUrl: current.sheetUrl,
      fetchedAt: current.fetchedAt,
      stale: current.stale || (previous?.stale ?? false),
    };
  }
}
