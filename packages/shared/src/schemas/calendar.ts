import { z } from 'zod';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const localDate = z.string().regex(DATE_REGEX, { error: 'Data non valida.' });
const color = z.string().regex(/^#[0-9a-f]{6}$/i, { error: 'Colore non valido.' });

/** True for a real calendar date ("2026-02-30" is not one). */
export function isValidDate(value: string): boolean {
  if (!DATE_REGEX.test(value)) return false;
  const [year = 0, month = 0, day = 0] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

// --- Calendars ------------------------------------------------------------------------------

export const calendarInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: 'Dai un nome al calendario.' })
    .max(40, { error: 'Al massimo 40 caratteri.' }),
  color,
});
export type CalendarInput = z.infer<typeof calendarInputSchema>;

export const calendarSchema = calendarInputSchema.extend({
  id: z.number().int(),
  sortOrder: z.number().int(),
  eventCount: z.number().int().nonnegative(),
});
export type Calendar = z.infer<typeof calendarSchema>;

export const calendarListSchema = z.object({ calendars: z.array(calendarSchema) });
export const calendarOrderSchema = z.object({ ids: z.array(z.number().int()).min(1) });

// --- Reminders ------------------------------------------------------------------------------

/** Longest reminder offset: one week before. */
export const REMINDER_MAX_MINUTES = 7 * 24 * 60;
export const REMINDERS_MAX = 5;

/**
 * Minutes before the start. For all-day events and tasks due on a date, the reference is 09:00
 * of that day (0 = "alle 9:00 del giorno", 1440 = "il giorno prima alle 9:00").
 */
export const remindersSchema = z
  .array(
    z.number().int().min(0).max(REMINDER_MAX_MINUTES, { error: 'Al massimo una settimana prima.' }),
  )
  .max(REMINDERS_MAX, { error: `Al massimo ${String(REMINDERS_MAX)} promemoria.` })
  .transform((values) => [...new Set(values)].sort((a, b) => a - b));

/** Hour (local time) to which reminders of all-day items refer. */
export const ALL_DAY_REMINDER_HOUR = 9;

// --- Events ---------------------------------------------------------------------------------

export const EVENT_TITLE_MAX = 200;
export const EVENT_DESCRIPTION_MAX = 10_000;
export const EVENT_LOCATION_MAX = 300;
export const RRULE_MAX_LENGTH = 500;

/**
 * Timing shared by inputs and outputs. All-day: `start`/`end` are dates and `end` is exclusive
 * (as in iCalendar and FullCalendar). Timed: ISO 8601 instants.
 */
const timingShape = {
  allDay: z.boolean(),
  start: z.string(),
  end: z.string(),
};

function checkTiming(
  value: { allDay: boolean; start: string; end: string },
  ctx: z.RefinementCtx,
): void {
  if (value.allDay) {
    if (!isValidDate(value.start))
      ctx.addIssue({ code: 'custom', path: ['start'], message: 'Data di inizio non valida.' });
    if (!isValidDate(value.end))
      ctx.addIssue({ code: 'custom', path: ['end'], message: 'Data di fine non valida.' });
    else if (value.end <= value.start) {
      ctx.addIssue({
        code: 'custom',
        path: ['end'],
        message: 'La fine deve essere dopo l’inizio.',
      });
    }
    return;
  }
  const start = Date.parse(value.start);
  const end = Date.parse(value.end);
  const isIso = (text: string) => z.iso.datetime({ offset: true }).safeParse(text).success;
  if (!isIso(value.start) || Number.isNaN(start)) {
    ctx.addIssue({ code: 'custom', path: ['start'], message: 'Inizio non valido.' });
  } else if (!isIso(value.end) || Number.isNaN(end)) {
    ctx.addIssue({ code: 'custom', path: ['end'], message: 'Fine non valida.' });
  } else if (end < start) {
    ctx.addIssue({ code: 'custom', path: ['end'], message: 'La fine deve essere dopo l’inizio.' });
  } else if (end - start > 366 * 24 * 3600 * 1000) {
    ctx.addIssue({
      code: 'custom',
      path: ['end'],
      message: 'Un evento può durare al massimo un anno.',
    });
  }
}

const eventFields = {
  calendarId: z.number().int(),
  title: z
    .string()
    .trim()
    .min(1, { error: 'Dai un titolo all’evento.' })
    .max(EVENT_TITLE_MAX, { error: `Al massimo ${String(EVENT_TITLE_MAX)} caratteri.` }),
  description: z.string().max(EVENT_DESCRIPTION_MAX, { error: 'Descrizione troppo lunga.' }),
  location: z
    .string()
    .trim()
    .max(EVENT_LOCATION_MAX, { error: `Al massimo ${String(EVENT_LOCATION_MAX)} caratteri.` }),
  ...timingShape,
  /** RRULE without "RRULE:" (e.g. "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"), null if not recurring. */
  rrule: z
    .string()
    .trim()
    .min(1)
    .max(RRULE_MAX_LENGTH, { error: 'Regola di ricorrenza troppo lunga.' })
    .nullable(),
  reminders: remindersSchema,
};

export const eventInputSchema = z.object(eventFields).superRefine(checkTiming);
export type EventInput = z.input<typeof eventInputSchema>;

/**
 * Which occurrences an edit or a deletion of a recurring event affects: the whole series, one
 * occurrence, or one occurrence and all the following ones.
 */
export const EDIT_SCOPES = ['all', 'this', 'following'] as const;
export type EditScope = (typeof EDIT_SCOPES)[number];

export const eventUpdateSchema = z
  .object({
    ...eventFields,
    scope: z.enum(EDIT_SCOPES),
    /** Required for "this" and "following": the occurrence being edited. */
    recurrenceId: z.string().max(40).nullable(),
    /** Optimistic concurrency: the `sequence` the client saw (409 if it changed meanwhile). */
    expectedSequence: z.number().int().nonnegative().optional(),
  })
  .superRefine(checkTiming)
  .superRefine((value, ctx) => {
    if (value.scope !== 'all' && value.recurrenceId === null) {
      ctx.addIssue({ code: 'custom', path: ['recurrenceId'], message: 'Occorrenza mancante.' });
    }
  });
export type EventUpdate = z.input<typeof eventUpdateSchema>;

export const eventDeleteQuerySchema = z.object({
  scope: z.enum(EDIT_SCOPES).default('all'),
  recurrenceId: z.string().max(40).optional(),
});

/** The series as stored (the first occurrence's timing). */
export const eventSchema = z.object({
  uid: z.string(),
  calendarId: z.number().int(),
  title: z.string(),
  description: z.string(),
  location: z.string(),
  allDay: z.boolean(),
  start: z.string(),
  end: z.string(),
  timeZone: z.string(),
  rrule: z.string().nullable(),
  reminders: z.array(z.number().int()),
  sequence: z.number().int(),
  /** Occurrences removed from the series or edited on their own. */
  exceptionCount: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable(),
});
export type CalendarEvent = z.infer<typeof eventSchema>;

/** One occurrence as shown in the calendar (a non-recurring event has exactly one). */
export const eventOccurrenceSchema = z.object({
  /** Unique in a response: uid + recurrence id. */
  key: z.string(),
  uid: z.string(),
  /** Original start of this occurrence (UTC ISO instant, or date if all-day); null if single. */
  recurrenceId: z.string().nullable(),
  calendarId: z.number().int(),
  title: z.string(),
  description: z.string(),
  location: z.string(),
  allDay: z.boolean(),
  start: z.string(),
  end: z.string(),
  reminders: z.array(z.number().int()),
  /** Part of a series (editing asks "this / following / all"). */
  recurring: z.boolean(),
  /** This occurrence was edited on its own. */
  overridden: z.boolean(),
  sequence: z.number().int(),
});
export type EventOccurrence = z.infer<typeof eventOccurrenceSchema>;

export const eventDetailSchema = z.object({
  event: eventSchema,
  /** The requested occurrence (with its own edits), when a recurrence id was given. */
  occurrence: eventOccurrenceSchema.nullable(),
});
export type EventDetail = z.infer<typeof eventDetailSchema>;

/** Calendar range: local (Italian) dates, `to` exclusive, at most ~13 months. */
export const OCCURRENCE_RANGE_MAX_DAYS = 400;
export const occurrenceQuerySchema = z
  .object({ from: localDate, to: localDate })
  .refine((value) => value.to > value.from, { error: 'Intervallo non valido.' })
  .refine(
    (value) =>
      (Date.parse(value.to) - Date.parse(value.from)) / 86_400_000 <= OCCURRENCE_RANGE_MAX_DAYS,
    { error: 'Intervallo troppo ampio.' },
  );

// --- Tasks ----------------------------------------------------------------------------------

export const TASK_TITLE_MAX = 300;
export const TASK_NOTES_MAX = 10_000;
export const TASK_PROJECT_MAX = 60;
export const TASK_PRIORITIES = [0, 1, 2, 3] as const;
/** 0 = nessuna, 1 = bassa, 2 = media, 3 = alta. */
export const TASK_PRIORITY_LABELS = ['Nessuna', 'Bassa', 'Media', 'Alta'] as const;

const taskFields = {
  title: z
    .string()
    .trim()
    .min(1, { error: 'Scrivi cosa c’è da fare.' })
    .max(TASK_TITLE_MAX, { error: `Al massimo ${String(TASK_TITLE_MAX)} caratteri.` }),
  notes: z.string().max(TASK_NOTES_MAX, { error: 'Note troppo lunghe.' }),
  /** A day ("entro il 5 dicembre") or an instant ("entro le 18:00 del 5 dicembre"), or neither. */
  dueDate: localDate.refine(isValidDate, { error: 'Data non valida.' }).nullable(),
  dueAt: z.iso.datetime({ offset: true }).nullable(),
  priority: z.literal(TASK_PRIORITIES, { error: 'Priorità non valida.' }),
  project: z
    .string()
    .trim()
    .max(TASK_PROJECT_MAX, { error: `Al massimo ${String(TASK_PROJECT_MAX)} caratteri.` })
    .nullable()
    .transform((value) => (value === '' ? null : value)),
  reminders: remindersSchema,
};

function checkDue(value: { dueDate: string | null; dueAt: string | null }, ctx: z.RefinementCtx) {
  if (value.dueDate !== null && value.dueAt !== null) {
    ctx.addIssue({ code: 'custom', path: ['dueAt'], message: 'Scegli una data oppure un orario.' });
  }
}

export const taskInputSchema = z
  .object({ ...taskFields, parentUid: z.string().nullable() })
  .superRefine(checkDue);
export type TaskInput = z.input<typeof taskInputSchema>;

export const taskUpdateSchema = z
  .object({ ...taskFields, completed: z.boolean() })
  .superRefine(checkDue);
export type TaskUpdate = z.input<typeof taskUpdateSchema>;

export const taskCompleteSchema = z.object({ completed: z.boolean() });
/** Rows of one group (or the subtasks of one task) in the order chosen by dragging. */
export const taskOrderSchema = z.object({ uids: z.array(z.uuid()).min(1).max(1000) });

const taskBase = z.object({
  uid: z.string(),
  parentUid: z.string().nullable(),
  title: z.string(),
  notes: z.string(),
  dueDate: z.string().nullable(),
  dueAt: z.iso.datetime().nullable(),
  priority: z.number().int().min(0).max(3),
  project: z.string().nullable(),
  /** Place chosen by dragging (see `manualOrder`); null = by due date and priority. */
  position: z.number().int().nullable(),
  reminders: z.array(z.number().int()),
  completedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable(),
});

export const taskSchema = taskBase.extend({ subtasks: z.array(taskBase) });
export type Task = z.infer<typeof taskSchema>;
export type Subtask = z.infer<typeof taskBase>;

export const TASK_STATUSES = ['open', 'done'] as const;
export const taskListQuerySchema = z.object({
  status: z.enum(TASK_STATUSES).default('open'),
  project: z.string().max(TASK_PROJECT_MAX).optional(),
});
export const taskListSchema = z.object({ tasks: z.array(taskSchema) });
export const taskProjectsSchema = z.object({
  projects: z.array(z.object({ name: z.string(), open: z.number().int() })),
});

/** A task with a due date, as shown in the calendar. */
export const taskOccurrenceSchema = z.object({
  key: z.string(),
  uid: z.string(),
  parentUid: z.string().nullable(),
  title: z.string(),
  allDay: z.boolean(),
  start: z.string(),
  priority: z.number().int(),
  project: z.string().nullable(),
  completed: z.boolean(),
});
export type TaskOccurrence = z.infer<typeof taskOccurrenceSchema>;

export const occurrenceListSchema = z.object({
  events: z.array(eventOccurrenceSchema),
  tasks: z.array(taskOccurrenceSchema),
});
export type OccurrenceList = z.infer<typeof occurrenceListSchema>;

// --- Trash ----------------------------------------------------------------------------------

export const calendarTrashSchema = z.object({
  events: z.array(eventSchema),
  tasks: z.array(taskSchema),
});

// --- .ics feeds -----------------------------------------------------------------------------

export const icsFeedInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: 'Dai un nome al feed.' })
    .max(60, { error: 'Al massimo 60 caratteri.' }),
  /** To-do with a due date appear as events. */
  includeTasks: z.boolean(),
  /** Only titles and times: no description or location. */
  hideDetails: z.boolean(),
  /** Calendars to publish; null = all, including those created later. */
  calendarIds: z.array(z.number().int()).min(1).nullable(),
});
export type IcsFeedInput = z.infer<typeof icsFeedInputSchema>;

export const icsFeedSchema = icsFeedInputSchema.extend({
  /** Empty when every listed calendar has since been deleted. */
  calendarIds: z.array(z.number().int()).nullable(),
  id: z.number().int(),
  createdAt: z.iso.datetime(),
  lastAccessAt: z.iso.datetime().nullable(),
});
export type IcsFeed = z.infer<typeof icsFeedSchema>;

export const icsFeedListSchema = z.object({ feeds: z.array(icsFeedSchema) });
/** Returned only when a feed is created or its address regenerated: the token is not stored. */
export const icsFeedCreatedSchema = z.object({ feed: icsFeedSchema, url: z.url() });
