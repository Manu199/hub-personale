import { z } from 'zod';

/** "2026-12": a month of the work-hours sheet. */
export const workMonthIdSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: 'Mese non valido (AAAA-MM).' });

export const workStatusSchema = z.object({
  configured: z.boolean(),
  /** Years with a document in WORK_HOURS_DOCUMENTS, ascending. */
  years: z.array(z.number().int()),
});
export type WorkStatus = z.infer<typeof workStatusSchema>;

export const workDaySchema = z.object({
  /** "2026-12-04". */
  date: z.string(),
  /** "6:00", as normalized from the sheet; null when the day is empty. */
  start: z.string().nullable(),
  end: z.string().nullable(),
  /** Worked minutes as the sheet computes them; null on an empty day. */
  minutes: z.number().int().nullable(),
});

/** A box of the sheet's totals (label and value exactly as the sheet shows them). */
export const workTotalSchema = z.object({
  cell: z.string(),
  label: z.string(),
  value: z.string(),
});

export const workMonthSchema = z.object({
  month: workMonthIdSchema,
  /** False when the sheet of that month does not exist yet. */
  exists: z.boolean(),
  days: z.array(workDaySchema),
  /** The month total from the sheet (or the sum of the days if the sheet total is unreadable). */
  totalMinutes: z.number().int(),
  daysWorked: z.number().int(),
  totals: z.array(workTotalSchema),
  /** Pay of the hours worked so far, in cents; null when the sheet has no hourly pay. */
  pay: z.object({ grossCents: z.number().int(), netCents: z.number().int().nullable() }).nullable(),
  /** Link to the year's Google document. */
  sheetUrl: z.string(),
  fetchedAt: z.iso.datetime(),
  /** Google did not answer: this is the last copy saved. */
  stale: z.boolean(),
});
export type WorkMonth = z.infer<typeof workMonthSchema>;

export const workSummarySchema = z.object({
  month: workMonthIdSchema,
  totalMinutes: z.number().int(),
  daysWorked: z.number().int(),
  /** Yesterday (Italian calendar): minutes, null when not worked. */
  yesterday: z.object({ date: z.string(), minutes: z.number().int().nullable() }),
  /**
   * The previous month up to the same day of the month, for a fair comparison; null when that
   * month is not available.
   */
  previousToDateMinutes: z.number().int().nullable(),
  /** This week, Monday to Sunday, next to last week. */
  week: z.object({
    minutes: z.number().int(),
    /** Last week up to the same day; null when its month is not available. */
    previousToDateMinutes: z.number().int().nullable(),
    days: z
      .array(
        z.object({
          date: z.string(),
          minutes: z.number().int(),
          previousMinutes: z.number().int(),
        }),
      )
      .length(7),
  }),
  sheetUrl: z.string(),
  fetchedAt: z.iso.datetime(),
  stale: z.boolean(),
});
export type WorkSummary = z.infer<typeof workSummarySchema>;

/** "8:00", "120:30": minutes as hours and minutes. */
export function formatWorkMinutes(minutes: number): string {
  const sign = minutes < 0 ? '-' : '';
  const abs = Math.abs(minutes);
  return `${sign}${String(Math.floor(abs / 60))}:${String(abs % 60).padStart(2, '0')}`;
}
