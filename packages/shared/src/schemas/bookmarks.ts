import { z } from 'zod';
import { normalizeTag } from '../diary/markdown';

export const BOOKMARK_URL_MAX = 2048;
export const BOOKMARK_TITLE_MAX = 300;
export const BOOKMARK_DESCRIPTION_MAX = 1000;
export const BOOKMARK_TAGS_MAX = 10;

export const BOOKMARK_STATUSES = ['unread', 'read', 'all'] as const;
export type BookmarkStatus = (typeof BOOKMARK_STATUSES)[number];

/** http(s) links only: a bookmark is something to open in the browser. */
export const bookmarkUrlSchema = z
  .string()
  .trim()
  .min(1, { error: 'Incolla un link.' })
  .max(BOOKMARK_URL_MAX, { error: 'Link troppo lungo.' })
  .refine(
    (value) => {
      try {
        const url = new URL(value);
        return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== '';
      } catch {
        return false;
      }
    },
    { error: 'Serve un link completo che inizi con http:// o https://.' },
  );

const bookmarkTagsSchema = z
  .array(z.string())
  .max(BOOKMARK_TAGS_MAX, { error: `Al massimo ${String(BOOKMARK_TAGS_MAX)} tag.` })
  .transform((tags, ctx) => {
    const normalized = new Set<string>();
    for (const raw of tags) {
      const tag = normalizeTag(raw);
      if (tag === null) {
        ctx.addIssue({ code: 'custom', message: `Tag non valido: ${raw}` });
        return z.NEVER;
      }
      normalized.add(tag);
    }
    return [...normalized];
  });

export const bookmarkInputSchema = z.object({
  url: bookmarkUrlSchema,
  tags: bookmarkTagsSchema.default([]),
});
export type BookmarkInput = z.input<typeof bookmarkInputSchema>;

export const bookmarkUpdateSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, { error: 'Il titolo non può essere vuoto.' })
      .max(BOOKMARK_TITLE_MAX, { error: 'Titolo troppo lungo.' }),
    description: z
      .string()
      .trim()
      .max(BOOKMARK_DESCRIPTION_MAX, { error: 'Descrizione troppo lunga.' }),
    tags: bookmarkTagsSchema,
    read: z.boolean(),
  })
  .partial();
export type BookmarkUpdate = z.input<typeof bookmarkUpdateSchema>;

/** Bookmarks on screen in the order chosen by dragging. */
export const bookmarkOrderSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(5000),
});

export const bookmarkSchema = z.object({
  id: z.number().int(),
  url: z.string(),
  /** Page title (or the address when the page could not be read). */
  title: z.string(),
  description: z.string(),
  siteName: z.string(),
  /** A preview image was saved: GET /api/bookmarks/:id/image. */
  hasImage: z.boolean(),
  tags: z.array(z.string()),
  readAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  /** The page could not be read when it was saved (offline, blocked, not HTML). */
  previewFailed: z.boolean(),
});
export type Bookmark = z.infer<typeof bookmarkSchema>;

export const bookmarkListQuerySchema = z.object({
  status: z.enum(BOOKMARK_STATUSES).default('unread'),
  tag: z.string().trim().max(60).optional(),
  q: z.string().trim().max(200).optional(),
});
export type BookmarkListQuery = z.input<typeof bookmarkListQuerySchema>;

export const bookmarkListSchema = z.object({
  bookmarks: z.array(bookmarkSchema),
  tags: z.array(z.object({ name: z.string(), count: z.number().int() })),
  unread: z.number().int(),
});
export type BookmarkList = z.infer<typeof bookmarkListSchema>;
