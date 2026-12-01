import { z } from 'zod';
import { TAG_MAX_LENGTH, normalizeTag } from '../diary/markdown';

// --- Categories -----------------------------------------------------------------------------

/** Icons offered for categories (lucide icon names, rendered by the web app). */
export const CATEGORY_ICONS = [
  'lightbulb',
  'notebook-pen',
  'graduation-cap',
  'book-open',
  'sparkles',
  'quote',
  'sticky-note',
  'folder',
  'heart',
  'star',
  'code',
  'server',
  'briefcase',
  'music',
  'camera',
  'plane',
  'dumbbell',
  'utensils',
  'pen-line',
  'brain',
] as const;
export type CategoryIcon = (typeof CATEGORY_ICONS)[number];

export const categoryInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: 'Dai un nome alla categoria.' })
    .max(40, { error: 'Al massimo 40 caratteri.' }),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, { error: 'Colore non valido.' }),
  icon: z.enum(CATEGORY_ICONS),
  template: z.string().max(10_000, { error: 'Modello troppo lungo.' }),
  /** Entries of this category can become flashcards (module "Ripasso"). */
  srsEnabled: z.boolean(),
});
export type CategoryInput = z.infer<typeof categoryInputSchema>;

export const categorySchema = categoryInputSchema.extend({
  id: z.number().int(),
  sortOrder: z.number().int(),
  entryCount: z.number().int().nonnegative(),
});
export type Category = z.infer<typeof categorySchema>;

export const categoryListSchema = z.object({ categories: z.array(categorySchema) });
export const categoryOrderSchema = z.object({ ids: z.array(z.number().int()).min(1) });

// --- Entries --------------------------------------------------------------------------------

export const ENTRY_TITLE_MAX = 200;
export const ENTRY_BODY_MAX = 200_000;
export const ENTRY_TAGS_MAX = 30;

const manualTagsSchema = z
  .array(z.string())
  .max(ENTRY_TAGS_MAX, { error: `Al massimo ${ENTRY_TAGS_MAX} tag.` })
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

export const entryFlagsSchema = z.object({
  important: z.boolean(),
  pinned: z.boolean(),
  review: z.boolean(),
  private: z.boolean(),
});
export type EntryFlags = z.infer<typeof entryFlagsSchema>;

export const entryInputSchema = entryFlagsSchema.extend({
  title: z
    .string()
    .trim()
    .max(ENTRY_TITLE_MAX, { error: `Titolo troppo lungo (massimo ${ENTRY_TITLE_MAX} caratteri).` })
    .nullable(),
  body: z.string().max(ENTRY_BODY_MAX, { error: 'Testo troppo lungo.' }),
  occurredAt: z.iso.datetime({ offset: true }),
  categoryId: z.number().int().positive(),
  /** Tags added by hand; `#hashtags` in the text are extracted automatically. */
  tags: manualTagsSchema,
});
export type EntryInput = z.input<typeof entryInputSchema>;

export const entryUpdateSchema = entryInputSchema.extend({
  /** The `updatedAt` the client started from: a mismatch means someone else saved meanwhile. */
  expectedUpdatedAt: z.iso.datetime(),
});
export type EntryUpdate = z.input<typeof entryUpdateSchema>;

export const entrySummarySchema = entryFlagsSchema.extend({
  id: z.string(),
  /** null when untitled, or when private and the vault is locked. */
  title: z.string().nullable(),
  excerpt: z.string().nullable(),
  occurredAt: z.iso.datetime(),
  localDate: z.string(),
  categoryId: z.number().int(),
  tags: z.array(z.string()),
  /** Private entry whose content cannot be shown right now (vault locked). */
  locked: z.boolean(),
  deletedAt: z.iso.datetime().nullable(),
  /** Search hit with the matched words wrapped in \u0001…\u0002 markers. */
  snippet: z.string().nullable(),
});
export type EntrySummary = z.infer<typeof entrySummarySchema>;

export const entryLinkSchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  occurredAt: z.iso.datetime(),
});

export const entryDetailSchema = entrySummarySchema.extend({
  body: z.string().nullable(),
  manualTags: z.array(z.string()),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** Entries that link here with [[this title]]. */
  backlinks: z.array(entryLinkSchema),
  /** [[Links]] written in this entry and the entries they point to (0, 1 or more). */
  links: z.array(z.object({ title: z.string(), targets: z.array(entryLinkSchema) })),
});
export type EntryDetail = z.infer<typeof entryDetailSchema>;

export const ENTRY_FLAG_FILTERS = ['important', 'pinned', 'review', 'private'] as const;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'Data non valida.' });

/** Combinable filters, used by the timeline, the search and saved filters. */
export const entryFilterSchema = z.object({
  q: z.string().trim().max(200).optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  tag: z.string().trim().max(TAG_MAX_LENGTH).optional(),
  flag: z.enum(ENTRY_FLAG_FILTERS).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
});
export type EntryFilter = z.infer<typeof entryFilterSchema>;

export const entryListQuerySchema = entryFilterSchema.extend({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  trash: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});
export type EntryListQuery = z.input<typeof entryListQuerySchema>;

export const entryPageSchema = z.object({
  entries: z.array(entrySummarySchema),
  nextCursor: z.string().nullable(),
});
export type EntryPage = z.infer<typeof entryPageSchema>;

export const tagSummarySchema = z.object({ path: z.string(), count: z.number().int() });
export const tagListSchema = z.object({ tags: z.array(tagSummarySchema) });
export type TagSummary = z.infer<typeof tagSummarySchema>;

export const titleSuggestionsSchema = z.object({
  titles: z.array(z.object({ id: z.string(), title: z.string() })),
});

export const heatmapSchema = z.object({
  days: z.array(z.object({ date: z.string(), count: z.number().int() })),
});
export type Heatmap = z.infer<typeof heatmapSchema>;

// --- Saved filters --------------------------------------------------------------------------

export const savedFilterInputSchema = z.object({
  name: z.string().trim().min(1, { error: 'Dai un nome al filtro.' }).max(60),
  filter: entryFilterSchema,
});
export const savedFilterSchema = savedFilterInputSchema.extend({ id: z.number().int() });
export type SavedFilter = z.infer<typeof savedFilterSchema>;
export const savedFilterListSchema = z.object({ filters: z.array(savedFilterSchema) });

// --- Private entries vault ------------------------------------------------------------------

export const VAULT_PASSPHRASE_MIN = 12;

const passphraseSchema = z
  .string()
  .min(VAULT_PASSPHRASE_MIN, {
    error: `La passphrase deve avere almeno ${VAULT_PASSPHRASE_MIN} caratteri.`,
  })
  .max(256);

export const vaultStatusSchema = z.object({
  configured: z.boolean(),
  unlocked: z.boolean(),
  unlockedUntil: z.iso.datetime().nullable(),
});
export type VaultStatus = z.infer<typeof vaultStatusSchema>;

export const vaultSetupSchema = z.object({ passphrase: passphraseSchema });
export const vaultRecoveryKeySchema = z.object({ recoveryKey: z.string() });

export const vaultUnlockSchema = z.union([
  z.object({ passphrase: z.string().min(1).max(256) }),
  z.object({ recoveryKey: z.string().min(1).max(100) }),
]);
export type VaultUnlock = z.infer<typeof vaultUnlockSchema>;

export const vaultChangePassphraseSchema = z.object({ newPassphrase: passphraseSchema });

// --- Export / import ------------------------------------------------------------------------

export const exportQuerySchema = z.object({
  /** How private entries are exported: still encrypted, or in clear (vault must be unlocked). */
  privateEntries: z.enum(['encrypted', 'plain', 'skip']).default('encrypted'),
});

export const importReportSchema = z.object({
  created: z.number().int(),
  updated: z.number().int(),
  unchanged: z.number().int(),
  categoriesCreated: z.number().int(),
  errors: z.array(z.object({ file: z.string(), message: z.string() })),
});
export type ImportReport = z.infer<typeof importReportSchema>;
