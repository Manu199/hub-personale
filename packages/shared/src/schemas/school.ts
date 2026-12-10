import { z } from 'zod';
import { OCCURRENCE_RANGE_MAX_DAYS } from './calendar';

/**
 * One item of the school register agenda (SOGI), as it arrives. It looks like a FullCalendar
 * event object, e.g. `{ start: "2026-12-11T21:00", end: "2026-12-1122:00", title, description
 * (HTML), color, textColor }`, but nothing guarantees every item has the same shape: only
 * `start` is required, every other field may be missing, null or of another type, and unknown
 * fields are kept. Dates are normalized on the server (see integrations/sogi/parse.ts).
 */
export const sogiAgendaItemSchema = z.looseObject({
  /** Not seen so far; used as the identity when present (FullCalendar's `id`). */
  id: z.union([z.string(), z.number()]).nullish().catch(null),
  start: z.string().trim().min(1),
  end: z.string().nullish().catch(null),
  title: z.string().nullish().catch(null),
  description: z.string().nullish().catch(null),
  allDay: z.boolean().nullish().catch(null),
  color: z.string().nullish().catch(null),
  textColor: z.string().nullish().catch(null),
});
export type SogiAgendaItem = z.infer<typeof sogiAgendaItemSchema>;

/** The whole answer must be a list; its items are validated one by one. */
export const sogiAgendaSchema = z.array(z.unknown());

export const schoolEventKindSchema = z.enum(['verifica', 'compito', 'appuntamento']);
export type SchoolEventKind = z.infer<typeof schoolEventKindSchema>;

export const schoolEventSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  /** Subject found in the description ("Storia"); null when the register does not say. */
  subject: z.string().nullable(),
  kind: schoolEventKindSchema,
  description: z.string(),
  allDay: z.boolean(),
  /** UTC ISO instant, or "YYYY-MM-DD" when all-day (end exclusive), like calendar occurrences. */
  start: z.string(),
  end: z.string(),
  sourceColor: z.string().nullable(),
  firstSeenAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** No longer in the register since then (hidden unless asked for). */
  removedAt: z.iso.datetime().nullable(),
});
export type SchoolEvent = z.infer<typeof schoolEventSchema>;

export const schoolEventListSchema = z.object({ events: z.array(schoolEventSchema) });
export type SchoolEventList = z.infer<typeof schoolEventListSchema>;

const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'Data non valida.' });

export const schoolEventQuerySchema = z
  .object({
    from: localDate,
    to: localDate,
    includeRemoved: z.enum(['1']).optional(),
  })
  .refine((value) => value.to > value.from, { error: 'Intervallo non valido.' })
  .refine(
    (value) =>
      (Date.parse(value.to) - Date.parse(value.from)) / 86_400_000 <= OCCURRENCE_RANGE_MAX_DAYS,
    { error: 'Intervallo troppo ampio.' },
  );

/** What a sync did. */
export const schoolSyncResultSchema = z.object({
  /** Items in the answer. */
  received: z.number().int(),
  created: z.number().int(),
  updated: z.number().int(),
  unchanged: z.number().int(),
  /** Back in the register after having disappeared. */
  restored: z.number().int(),
  /** Disappeared from the register (within the synced dates). */
  removed: z.number().int(),
  /** The same event twice in one answer: counted once. */
  duplicates: z.number().int(),
  /** Items that could not be read (no valid date…). */
  skipped: z.number().int(),
  /** First problems found while reading, in Italian (at most a few). */
  warnings: z.array(z.string()),
});
export type SchoolSyncResult = z.infer<typeof schoolSyncResultSchema>;

export const schoolSyncStateSchema = z.object({
  /** A source is set in .env (SOGI_SOURCE). */
  configured: z.boolean(),
  /** "http" = the real register with the owner's account; "file" = a local JSON file. */
  source: z.enum(['file', 'http']).nullable(),
  running: z.boolean(),
  lastAttemptAt: z.iso.datetime().nullable(),
  lastSuccessAt: z.iso.datetime().nullable(),
  /** Italian message of the last failed attempt; null when the last attempt worked. */
  lastError: z.string().nullable(),
  lastResult: schoolSyncResultSchema.nullable(),
  /** Dates the last sync covered ("YYYY-MM-DD", end exclusive). */
  window: z.object({ from: z.string(), to: z.string() }).nullable(),
  /** The register refused the login: the automatic sync is suspended until fixed. */
  loginBlocked: z.boolean(),
  /** Attempts left before the register locks the account (while loginBlocked). */
  attemptsLeft: z.number().int().nullable(),
});
export type SchoolSyncState = z.infer<typeof schoolSyncStateSchema>;
