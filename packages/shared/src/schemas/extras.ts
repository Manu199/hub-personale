import { z } from 'zod';

// --- Capture API tokens ---------------------------------------------------------------------

export const CAPTURE_TOKEN_NAME_MAX = 40;
/** Prefix of personal capture tokens, so they are recognisable if they leak. */
export const CAPTURE_TOKEN_PREFIX = 'qgc_';

export const captureTokenInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: 'Dai un nome al token (es. «Comandi Rapidi iPhone»).' })
    .max(CAPTURE_TOKEN_NAME_MAX, {
      error: `Al massimo ${String(CAPTURE_TOKEN_NAME_MAX)} caratteri.`,
    }),
});

export const captureTokenSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  /** First characters, to tell tokens apart ("qgc_Ab3d…"). */
  hint: z.string(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
  lastUsedIp: z.string().nullable(),
});
export type CaptureToken = z.infer<typeof captureTokenSchema>;

export const captureTokenListSchema = z.object({ tokens: z.array(captureTokenSchema) });

/** The secret is shown once, right after creation; only its hash is stored. */
export const createdCaptureTokenSchema = z.object({
  token: captureTokenSchema,
  secret: z.string(),
});
export type CreatedCaptureToken = z.infer<typeof createdCaptureTokenSchema>;

// --- Global search (Ctrl+K) -----------------------------------------------------------------

export const SEARCH_QUERY_MIN = 2;
export const SEARCH_LIMIT_PER_GROUP = 6;

export const searchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(SEARCH_QUERY_MIN, { error: `Scrivi almeno ${String(SEARCH_QUERY_MIN)} caratteri.` })
    .max(100, { error: 'Ricerca troppo lunga.' }),
});

export const globalSearchResultsSchema = z.object({
  entries: z.array(
    z.object({
      id: z.string(),
      title: z.string().nullable(),
      snippet: z.string().nullable(),
      occurredAt: z.iso.datetime(),
      /** Private entry while the vault is locked: only the date is known. */
      locked: z.boolean(),
    }),
  ),
  events: z.array(
    z.object({
      uid: z.string(),
      title: z.string(),
      /** Next occurrence (or the last one, for past events), Italian calendar day. */
      date: z.string(),
      /** "HH:mm" or null for all-day events. */
      time: z.string().nullable(),
      recurring: z.boolean(),
    }),
  ),
  tasks: z.array(
    z.object({
      uid: z.string(),
      title: z.string(),
      done: z.boolean(),
      dueDate: z.string().nullable(),
    }),
  ),
  files: z.object({
    /** False when Nextcloud is not configured or does not answer. */
    available: z.boolean(),
    items: z.array(
      z.object({
        path: z.string(),
        name: z.string(),
        kind: z.enum(['file', 'folder']),
        /** Folder to open in the Drive. */
        folder: z.string(),
      }),
    ),
  }),
  bookmarks: z.array(
    z.object({ id: z.number().int(), title: z.string(), url: z.string(), read: z.boolean() }),
  ),
});
export type GlobalSearchResults = z.infer<typeof globalSearchResultsSchema>;
