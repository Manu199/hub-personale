import { z } from 'zod';
import { TIMETABLE_WEEKDAYS } from '../calendar/timetable';
import { EVENT_LOCATION_MAX, EVENT_TITLE_MAX } from './calendar';

export const TIMETABLE_SLOTS_MAX = 80;
export const TIMETABLE_BREAKS_MAX = 60;
export const TIMETABLE_BREAK_NAME_MAX = 80;
/** A school year, with some room: longer periods are refused. */
export const TIMETABLE_DAYS_MAX = 400;

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u, { error: 'Ora non valida.' });
const date = z.iso.date({ error: 'Data non valida.' });

export const timetableSlotInputSchema = z
  .object({
    id: z.string().min(1).max(40),
    weekday: z.enum(TIMETABLE_WEEKDAYS),
    start: time,
    end: time,
    title: z
      .string()
      .trim()
      .min(1, { error: 'Scrivi la materia.' })
      .max(EVENT_TITLE_MAX, { error: `Al massimo ${String(EVENT_TITLE_MAX)} caratteri.` }),
    location: z
      .string()
      .trim()
      .max(EVENT_LOCATION_MAX, { error: `Al massimo ${String(EVENT_LOCATION_MAX)} caratteri.` }),
  })
  .refine((slot) => slot.end > slot.start, {
    path: ['end'],
    error: 'L’ora di fine deve essere dopo l’inizio.',
  });

export const timetableBreakInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .max(TIMETABLE_BREAK_NAME_MAX, {
        error: `Al massimo ${String(TIMETABLE_BREAK_NAME_MAX)} caratteri.`,
      }),
    from: date,
    to: date,
  })
  .refine((item) => item.to >= item.from, {
    path: ['to'],
    error: 'La fine deve essere uguale o dopo l’inizio.',
  });

export const timetableInputSchema = z
  .object({
    calendarId: z.number().int().positive(),
    startDate: date,
    endDate: date,
    nationalHolidays: z.boolean(),
    breaks: z
      .array(timetableBreakInputSchema)
      .max(TIMETABLE_BREAKS_MAX, { error: 'Troppi periodi di vacanza.' }),
    slots: z
      .array(timetableSlotInputSchema)
      .min(1, { error: 'Aggiungi almeno una lezione.' })
      .max(TIMETABLE_SLOTS_MAX, { error: 'Troppe lezioni.' }),
  })
  .superRefine((value, ctx) => {
    if (value.endDate <= value.startDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'La fine dell’anno deve essere dopo l’inizio.',
      });
    } else if (
      (Date.parse(value.endDate) - Date.parse(value.startDate)) / 86_400_000 >
      TIMETABLE_DAYS_MAX
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: `Al massimo ${String(TIMETABLE_DAYS_MAX)} giorni.`,
      });
    }
    const ids = new Set<string>();
    value.slots.forEach((slot, index) => {
      if (ids.has(slot.id)) {
        ctx.addIssue({ code: 'custom', path: ['slots', index, 'id'], message: 'Lezione doppia.' });
      }
      ids.add(slot.id);
    });
  });
export type TimetableInput = z.input<typeof timetableInputSchema>;

/** As stored and returned (no transforms: response schemas are only serialized). */
export const timetableSchema = z.object({
  calendarId: z.number().int(),
  startDate: z.string(),
  endDate: z.string(),
  nationalHolidays: z.boolean(),
  breaks: z.array(z.object({ name: z.string(), from: z.string(), to: z.string() })),
  slots: z.array(
    z.object({
      id: z.string(),
      weekday: z.enum(TIMETABLE_WEEKDAYS),
      start: z.string(),
      end: z.string(),
      title: z.string(),
      location: z.string(),
    }),
  ),
  updatedAt: z.iso.datetime(),
});
export type Timetable = z.infer<typeof timetableSchema>;

export const timetableResponseSchema = z.object({ timetable: timetableSchema.nullable() });
