import { z } from 'zod';

export const HABIT_FREQUENCIES = ['daily', 'weekly'] as const;
export type HabitFrequency = (typeof HABIT_FREQUENCIES)[number];
export const HABIT_FREQUENCY_LABELS: Record<HabitFrequency, string> = {
  daily: 'Ogni giorno',
  weekly: 'Ogni settimana',
};

export const HABIT_NAME_MAX = 60;
/** Daily: times per day. Weekly: times per week. */
export const HABIT_TARGET_MAX = 50;
/** How far back a day can be ticked (and how much history the heatmap shows). */
export const HABIT_HISTORY_DAYS = 371;
/** Window of the "costanza" percentage. */
export const HABIT_CONSISTENCY_DAYS = 30;
export const HABIT_CONSISTENCY_WEEKS = 12;

/** ISO weekdays, 1 = Monday … 7 = Sunday. */
export const WEEKDAY_SHORT_LABELS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'] as const;

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const habitFields = {
  name: z
    .string()
    .trim()
    .min(1, { error: 'Dai un nome all’abitudine.' })
    .max(HABIT_NAME_MAX, { error: `Al massimo ${String(HABIT_NAME_MAX)} caratteri.` }),
  /** One emoji (or a short symbol). */
  icon: z
    .string()
    .trim()
    .min(1, { error: 'Scegli un’icona.' })
    .max(16, { error: 'Icona non valida.' }),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, { error: 'Colore non valido.' }),
  frequency: z.enum(HABIT_FREQUENCIES),
  target: z
    .number()
    .int()
    .min(1, { error: 'L’obiettivo è almeno 1.' })
    .max(HABIT_TARGET_MAX, { error: `Al massimo ${String(HABIT_TARGET_MAX)}.` }),
  /** Daily habits: the days it is due. Ignored (all days) for weekly habits. */
  weekdays: z
    .array(z.number().int().min(1).max(7))
    .min(1, { error: 'Scegli almeno un giorno.' })
    .transform((days) => [...new Set(days)].sort((a, b) => a - b)),
};

export const habitInputSchema = z.object(habitFields);
export type HabitInput = z.input<typeof habitInputSchema>;

export const habitDaySchema = z.object({
  date: z.string(),
  count: z.number().int(),
  /** The habit was due that day (daily habits outside their weekdays are not). */
  due: z.boolean(),
  done: z.boolean(),
});
export type HabitDay = z.infer<typeof habitDaySchema>;

export const habitSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  icon: z.string(),
  color: z.string(),
  frequency: z.enum(HABIT_FREQUENCIES),
  target: z.number().int(),
  weekdays: z.array(z.number().int()),
  sortOrder: z.number().int(),
  archived: z.boolean(),
  createdAt: z.iso.datetime(),
  /** Today (Italian calendar day) at the time of the response. */
  today: habitDaySchema,
  /** Weekly habits: count so far this week (Monday-Sunday); daily: today's count. */
  periodCount: z.number().int(),
  /** Daily: consecutive due days done. Weekly: consecutive weeks reaching the target. */
  streak: z.number().int(),
  bestStreak: z.number().int(),
  /** Percentage of due days (or weeks) done in the recent window; null before the first one. */
  consistency: z.number().int().nullable(),
  /** The last 7 days, oldest first. */
  lastDays: z.array(habitDaySchema),
});
export type Habit = z.infer<typeof habitSchema>;

export const habitListSchema = z.object({ habits: z.array(habitSchema) });
export const habitListQuerySchema = z.object({
  archived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export const habitUpdateSchema = z.object({ ...habitFields, archived: z.boolean() });
export type HabitUpdate = z.input<typeof habitUpdateSchema>;

export const habitLogInputSchema = z.object({
  count: z.number().int().min(0).max(99, { error: 'Al massimo 99.' }),
});

export const habitDateParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  date: z.string().regex(DATE_REGEX, { error: 'Data non valida.' }),
});

export const habitHistorySchema = z.object({
  from: z.string(),
  to: z.string(),
  days: z.array(habitDaySchema),
});
export type HabitHistory = z.infer<typeof habitHistorySchema>;

export const habitOrderSchema = z.object({ ids: z.array(z.number().int()).min(1) });
