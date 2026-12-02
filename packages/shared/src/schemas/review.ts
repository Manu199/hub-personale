import { z } from 'zod';
import { clozeOrdinals } from '../review/cloze';

export const CARD_KINDS = ['basic', 'cloze'] as const;
export type CardKind = (typeof CARD_KINDS)[number];

/** FSRS card states. */
export const CARD_STATES = ['new', 'learning', 'review', 'relearning'] as const;
export type CardState = (typeof CARD_STATES)[number];
export const CARD_STATE_LABELS: Record<CardState, string> = {
  new: 'Nuova',
  learning: 'In apprendimento',
  review: 'Da ripassare',
  relearning: 'Da riapprendere',
};

/** Again / Hard / Good / Easy, as in FSRS. */
export const REVIEW_RATINGS = [1, 2, 3, 4] as const;
export type ReviewRating = (typeof REVIEW_RATINGS)[number];
export const REVIEW_RATING_LABELS: Record<ReviewRating, string> = {
  1: 'Di nuovo',
  2: 'Difficile',
  3: 'Bene',
  4: 'Facile',
};

export const CARD_FRONT_MAX = 2000;
export const CARD_BACK_MAX = 5000;
export const CLOZE_MAX = 30;
/** New cards introduced per day, unless changed in the review settings. */
export const DEFAULT_NEW_CARDS_PER_DAY = 20;

const front = z
  .string()
  .trim()
  .min(1, { error: 'Scrivi la domanda.' })
  .max(CARD_FRONT_MAX, { error: 'Domanda troppo lunga.' });
const back = z.string().trim().max(CARD_BACK_MAX, { error: 'Testo troppo lungo.' });
const clozeText = z
  .string()
  .trim()
  .min(1, { error: 'Scrivi il testo.' })
  .max(CARD_BACK_MAX, { error: 'Testo troppo lungo.' })
  .superRefine((value, ctx) => {
    const count = clozeOrdinals(value).length;
    if (count === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Nascondi almeno una parte con {{c1::…}}.',
      });
    } else if (count > CLOZE_MAX) {
      ctx.addIssue({ code: 'custom', message: `Al massimo ${String(CLOZE_MAX)} lacune.` });
    }
  });

/** What the editor sends: a question/answer pair, or a cloze text (one card per {{cN::…}}). */
export const cardContentSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('basic'),
    front,
    back: back.min(1, { error: 'Scrivi la risposta.' }),
  }),
  z.object({ kind: z.literal('cloze'), text: clozeText, extra: back }),
]);
export type CardContent = z.input<typeof cardContentSchema>;

export const cardInputSchema = z.intersection(
  z.object({ entryId: z.uuid({ error: 'Voce non valida.' }) }),
  cardContentSchema,
);
export type CardInput = z.input<typeof cardInputSchema>;

export const cardSchema = z.object({
  id: z.number().int(),
  entryId: z.string(),
  /** null for an untitled entry. */
  entryTitle: z.string().nullable(),
  kind: z.enum(CARD_KINDS),
  /** Basic: the question. Cloze: the whole text with its {{cN::…}} deletions. */
  front: z.string(),
  /** Basic: the answer. Cloze: optional extra shown with the answer. */
  back: z.string(),
  /** Cloze: which deletion this card asks. */
  clozeOrdinal: z.number().int().nullable(),
  /** Cloze: cards made from the same text share it (edited and deleted together). */
  groupId: z.string().nullable(),
  state: z.enum(CARD_STATES),
  due: z.iso.datetime(),
  reps: z.number().int(),
  lapses: z.number().int(),
  suspended: z.boolean(),
  lastReview: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type Card = z.infer<typeof cardSchema>;

export const cardListSchema = z.object({ cards: z.array(cardSchema) });
export const cardListQuerySchema = z.object({
  entryId: z.uuid().optional(),
  tag: z.string().trim().max(200).optional(),
  q: z.string().trim().max(200).optional(),
});

export const cardSuspendSchema = z.object({ suspended: z.boolean() });

export const reviewQueueQuerySchema = z.object({
  /** Only cards of entries with this tag (or a child tag: "scuola" includes "scuola/reti"). */
  tag: z.string().trim().max(200).optional(),
});

/** Days until the card is due again after each rating (fractions: minutes/hours). */
export const reviewIntervalsSchema = z.object({
  1: z.number(),
  2: z.number(),
  3: z.number(),
  4: z.number(),
});
export type ReviewIntervals = z.infer<typeof reviewIntervalsSchema>;

export const reviewCountsSchema = z.object({
  /** New cards still to introduce today. */
  new: z.number().int(),
  learning: z.number().int(),
  review: z.number().int(),
  /** new + learning + review. */
  total: z.number().int(),
});
export type ReviewCounts = z.infer<typeof reviewCountsSchema>;

export const reviewQueueSchema = z.object({
  counts: reviewCountsSchema,
  /** The next cards, in the order to show them (at most 20), with the interval of each rating. */
  cards: z.array(cardSchema.extend({ intervals: reviewIntervalsSchema })),
  /** Learning cards due later today: the session can resume when this time comes. */
  nextLearningAt: z.iso.datetime().nullable(),
});
export type ReviewQueue = z.infer<typeof reviewQueueSchema>;

export const reviewAnswerSchema = z.object({
  rating: z.literal(REVIEW_RATINGS, { error: 'Valutazione non valida.' }),
  /** Time spent on the card (capped at 10 minutes: longer means the phone was put down). */
  durationMs: z
    .number()
    .int()
    .min(0)
    .max(24 * 3600 * 1000),
});

export const reviewAnswerResultSchema = z.object({ card: cardSchema });

export const reviewUndoResultSchema = z.object({
  /** The card whose last review was undone, back in the queue. */
  card: cardSchema.nullable(),
});

export const reviewStatsSchema = z.object({
  totalCards: z.number().int(),
  byState: z.object({
    new: z.number().int(),
    learning: z.number().int(),
    review: z.number().int(),
    relearning: z.number().int(),
  }),
  suspended: z.number().int(),
  reviewedToday: z.number().int(),
  /** Share of "remembered" answers (not "Di nuovo") on cards in review, last 30 days. */
  retention: z.number().nullable(),
  /** Reviews per day, last 30 days (oldest first). */
  history: z.array(z.object({ date: z.string(), count: z.number().int() })),
  /** Cards coming due per day, next 14 days (today first; today includes overdue). */
  forecast: z.array(z.object({ date: z.string(), count: z.number().int() })),
});
export type ReviewStats = z.infer<typeof reviewStatsSchema>;

export const reviewSettingsSchema = z.object({
  newPerDay: z.number().int().min(0, { error: 'Almeno 0.' }).max(500, { error: 'Al massimo 500.' }),
  /** Target probability of remembering a card when it comes due (FSRS desired retention). */
  desiredRetention: z
    .number()
    .min(0.7, { error: 'Almeno 70%.' })
    .max(0.97, { error: 'Al massimo 97%.' }),
});
export type ReviewSettings = z.infer<typeof reviewSettingsSchema>;
