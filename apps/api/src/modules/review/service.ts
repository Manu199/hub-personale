import { DefaultScheduler } from 'ts-fsrs';
import { z } from 'zod';
import {
  addDays,
  CARD_STATES,
  clozeOrdinals,
  DEFAULT_NEW_CARDS_PER_DAY,
  normalizeTag,
  reviewSettingsSchema,
  type Card,
  type cardContentSchema,
  type ReviewCounts,
  type ReviewIntervals,
  type ReviewQueue,
  type ReviewRating,
  type ReviewSettings,
  type ReviewStats,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { uuidv7 } from '../../lib/ids';
import { AppError } from '../../lib/errors';
import { fromRomeWallTime, localDateOf } from '../../lib/time';
import { escapeLike } from '../diary/entries';
import { getSetting, setSetting } from '../settings/repo';

type CardContentData = z.output<typeof cardContentSchema>;
type Scheduler = Awaited<ReturnType<typeof DefaultScheduler>>;
/**
 * The card the scheduler reads and returns. ts-fsrs types `newCard()`/`review()` results without
 * the FSRS-7 fields (`stabilityFast`), although they are there at runtime: hence the casts below.
 */
type FsrsCard = Extract<Parameters<Scheduler['review']>[0]['card'], { stabilityFast: number }>;

const SETTINGS_KEY = 'review.settings';
const DEFAULT_SETTINGS: ReviewSettings = {
  newPerDay: DEFAULT_NEW_CARDS_PER_DAY,
  desiredRetention: 0.9,
};
/** Learning steps due within this window are shown now rather than making the user wait. */
const LEARN_AHEAD_MS = 20 * 60_000;
const QUEUE_SIZE = 20;
const DAY_MS = 86_400_000;
/** Longer than this, the phone was put down: the time is not representative. */
const MAX_DURATION_MS = 10 * 60_000;

interface CardRow {
  id: number;
  uid: string;
  entry_id: number;
  kind: 'basic' | 'cloze';
  front: string;
  back: string;
  cloze_ordinal: number | null;
  group_id: string | null;
  state: number;
  schedule_status: string;
  due_at: number;
  last_review_at: number | null;
  stability: number;
  stability_fast: number;
  difficulty: number;
  scheduled_days: number;
  learning_step: number;
  reps: number;
  lapses: number;
  suspended: number;
  created_at: number;
  updated_at: number;
  entry_uid: string;
  entry_title: string | null;
}

const previousSchema = z.object({
  state: z.number(),
  schedule_status: z.string(),
  due_at: z.number(),
  last_review_at: z.number().nullable(),
  stability: z.number(),
  stability_fast: z.number(),
  difficulty: z.number(),
  scheduled_days: z.number(),
  learning_step: z.number(),
  reps: z.number(),
  lapses: z.number(),
});

const SELECT_CARD = `SELECT c.*, e.uid AS entry_uid, e.title AS entry_title
  FROM cards c JOIN entries e ON e.id = c.entry_id`;

/**
 * Spaced repetition with FSRS (ts-fsrs 6, FSRS-7 model): cards made from diary entries of the
 * categories with "ripasso" on, a daily queue, Again/Hard/Good/Easy answers, undo and statistics.
 */
export class ReviewService {
  private constructor(
    private readonly database: DatabaseHandle,
    private scheduler: Scheduler,
    private readonly now: () => number,
  ) {}

  static async create(database: DatabaseHandle, now: () => number): Promise<ReviewService> {
    const settings = getSetting(database.db, SETTINGS_KEY, reviewSettingsSchema, DEFAULT_SETTINGS);
    return new ReviewService(database, await buildScheduler(settings), now);
  }

  private get sqlite() {
    return this.database.sqlite;
  }

  // --- Settings -----------------------------------------------------------------------------

  settings(): ReviewSettings {
    return getSetting(this.database.db, SETTINGS_KEY, reviewSettingsSchema, DEFAULT_SETTINGS);
  }

  async updateSettings(settings: ReviewSettings): Promise<ReviewSettings> {
    this.scheduler = await buildScheduler(settings);
    setSetting(this.database.db, SETTINGS_KEY, settings, new Date(this.now()));
    return settings;
  }

  // --- Cards --------------------------------------------------------------------------------

  private toCard(row: CardRow): Card {
    return {
      id: row.id,
      entryId: row.entry_uid,
      entryTitle: row.entry_title,
      kind: row.kind,
      front: row.front,
      back: row.back,
      clozeOrdinal: row.cloze_ordinal,
      groupId: row.group_id,
      state: CARD_STATES[row.state] ?? 'new',
      due: new Date(row.due_at).toISOString(),
      reps: row.reps,
      lapses: row.lapses,
      suspended: row.suspended === 1,
      lastReview: row.last_review_at === null ? null : new Date(row.last_review_at).toISOString(),
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  private row(id: number): CardRow {
    const row = this.sqlite.prepare(`${SELECT_CARD} WHERE c.id = ?`).get(id) as CardRow | undefined;
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Scheda non trovata.');
    return row;
  }

  get(id: number): Card {
    return this.toCard(this.row(id));
  }

  list(filter: {
    entryId?: string | undefined;
    tag?: string | undefined;
    q?: string | undefined;
  }): Card[] {
    const where = ['e.deleted_at IS NULL'];
    const params: unknown[] = [];
    if (filter.entryId) {
      where.push('e.uid = ?');
      params.push(filter.entryId);
    }
    if (filter.tag) this.addTagFilter(filter.tag, where, params);
    if (filter.q) {
      where.push(`(c.front LIKE ? ESCAPE '\\' OR c.back LIKE ? ESCAPE '\\')`);
      const pattern = `%${escapeLike(filter.q)}%`;
      params.push(pattern, pattern);
    }
    const rows = this.sqlite
      .prepare(
        `${SELECT_CARD} WHERE ${where.join(' AND ')}
         ORDER BY c.created_at DESC, c.group_id, c.cloze_ordinal LIMIT 500`,
      )
      .all(...params) as CardRow[];
    return rows.map((row) => this.toCard(row));
  }

  private addTagFilter(raw: string, where: string[], params: unknown[]): void {
    const tag = normalizeTag(raw);
    if (tag === null) throw new AppError(400, 'BAD_REQUEST', 'Tag non valido.');
    where.push(
      `EXISTS (SELECT 1 FROM entry_tags et JOIN tags t ON t.id = et.tag_id
        WHERE et.entry_id = e.id AND (t.path = ? OR t.path LIKE ? ESCAPE '\\'))`,
    );
    params.push(tag, `${escapeLike(tag)}/%`);
  }

  /** The entry a card is made from: existing, not private, in a category with review on. */
  private cardEntry(entryUid: string): number {
    const entry = this.sqlite
      .prepare(
        `SELECT e.id, e.is_private, e.deleted_at, c.srs_enabled, c.name AS category
         FROM entries e JOIN categories c ON c.id = e.category_id WHERE e.uid = ?`,
      )
      .get(entryUid) as
      | {
          id: number;
          is_private: number;
          deleted_at: number | null;
          srs_enabled: number;
          category: string;
        }
      | undefined;
    if (entry?.deleted_at !== null) {
      throw new AppError(404, 'NOT_FOUND', 'Voce non trovata.');
    }
    if (entry.is_private === 1) {
      throw new AppError(
        400,
        'BAD_REQUEST',
        'Le voci private non possono avere schede: il loro contenuto resta solo cifrato.',
      );
    }
    if (entry.srs_enabled === 0) {
      throw new AppError(
        400,
        'BAD_REQUEST',
        `La categoria «${entry.category}» non ha il ripasso attivo: attivalo dalle categorie del diario.`,
      );
    }
    return entry.id;
  }

  private insertCard(
    entryId: number,
    content: { kind: 'basic' | 'cloze'; front: string; back: string },
    clozeOrdinal: number | null,
    groupId: string | null,
  ): number {
    const now = this.now();
    const uid = uuidv7(now);
    const fsrs = this.scheduler.newCard({ now: new Date(now) }) as unknown as FsrsCard;
    const result = this.sqlite
      .prepare(
        `INSERT INTO cards (uid, entry_id, kind, front, back, cloze_ordinal, group_id, state,
           schedule_status, due_at, last_review_at, stability, stability_fast, difficulty,
           scheduled_days, learning_step, reps, lapses, suspended, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`,
      )
      .run(
        uid,
        entryId,
        content.kind,
        content.front,
        content.back,
        clozeOrdinal,
        groupId,
        fsrs.state,
        fsrs.scheduleStatus,
        now,
        fsrs.stability,
        fsrs.stabilityFast,
        fsrs.difficulty,
        fsrs.scheduledDays,
        fsrs.learningStep,
        now,
        now,
      );
    return Number(result.lastInsertRowid);
  }

  /** A basic card, or one card per deletion of a cloze text. Returns the created cards. */
  create(entryUid: string, content: CardContentData): Card[] {
    const entryId = this.cardEntry(entryUid);
    const ids = this.sqlite.transaction(() => {
      if (content.kind === 'basic') {
        return [this.insertCard(entryId, content, null, null)];
      }
      const groupId = uuidv7(this.now());
      return clozeOrdinals(content.text).map((ordinal) =>
        this.insertCard(
          entryId,
          { kind: 'cloze', front: content.text, back: content.extra },
          ordinal,
          groupId,
        ),
      );
    })();
    return ids.map((id) => this.get(id));
  }

  /**
   * Edits a card. For cloze cards the whole text changes: siblings keep their progress, removed
   * deletions lose their card and new ones get a new card.
   */
  update(id: number, content: CardContentData): Card[] {
    const row = this.row(id);
    if (row.kind !== content.kind) {
      throw new AppError(400, 'BAD_REQUEST', 'Non puoi cambiare il tipo di una scheda.');
    }
    const now = this.now();
    if (content.kind === 'basic') {
      this.sqlite
        .prepare('UPDATE cards SET front = ?, back = ?, updated_at = ? WHERE id = ?')
        .run(content.front, content.back, now, id);
      return [this.get(id)];
    }
    const groupId = row.group_id ?? uuidv7(now);
    const siblings = this.siblings(row);
    const ordinals = clozeOrdinals(content.text);
    this.sqlite.transaction(() => {
      for (const sibling of siblings) {
        if (sibling.cloze_ordinal === null || !ordinals.includes(sibling.cloze_ordinal)) {
          this.sqlite.prepare('DELETE FROM cards WHERE id = ?').run(sibling.id);
        } else {
          this.sqlite
            .prepare(
              'UPDATE cards SET front = ?, back = ?, group_id = ?, updated_at = ? WHERE id = ?',
            )
            .run(content.text, content.extra, groupId, now, sibling.id);
        }
      }
      const existing = new Set(siblings.map((sibling) => sibling.cloze_ordinal));
      for (const ordinal of ordinals) {
        if (existing.has(ordinal)) continue;
        this.insertCard(
          row.entry_id,
          { kind: 'cloze', front: content.text, back: content.extra },
          ordinal,
          groupId,
        );
      }
    })();
    return (
      this.sqlite
        .prepare(`${SELECT_CARD} WHERE c.group_id = ? ORDER BY c.cloze_ordinal`)
        .all(groupId) as CardRow[]
    ).map((card) => this.toCard(card));
  }

  private siblings(row: CardRow): CardRow[] {
    if (row.group_id === null) return [row];
    return this.sqlite
      .prepare(`${SELECT_CARD} WHERE c.group_id = ?`)
      .all(row.group_id) as CardRow[];
  }

  /** Deletes a card; for cloze cards, all the cards of the same text. */
  delete(id: number): void {
    const row = this.row(id);
    if (row.group_id === null) {
      this.sqlite.prepare('DELETE FROM cards WHERE id = ?').run(id);
    } else {
      this.sqlite.prepare('DELETE FROM cards WHERE group_id = ?').run(row.group_id);
    }
  }

  setSuspended(id: number, suspended: boolean): Card {
    this.row(id);
    this.sqlite
      .prepare('UPDATE cards SET suspended = ?, updated_at = ? WHERE id = ?')
      .run(suspended ? 1 : 0, this.now(), id);
    return this.get(id);
  }

  // --- Queue and answers --------------------------------------------------------------------

  private today(): string {
    return localDateOf(this.now());
  }

  private endOfToday(): number {
    return fromRomeWallTime(addDays(this.today(), 1), 0, 0);
  }

  private newIntroducedToday(): number {
    return (
      this.sqlite
        .prepare(
          `SELECT count(DISTINCT card_id) AS n FROM card_reviews
           WHERE local_date = ? AND previous_state = 0`,
        )
        .get(this.today()) as { n: number }
    ).n;
  }

  /** Active cards (not suspended, entry not in the trash), optionally of one tag. */
  private activeWhere(tag: string | undefined): { where: string[]; params: unknown[] } {
    const where = ['c.suspended = 0', 'e.deleted_at IS NULL'];
    const params: unknown[] = [];
    if (tag) this.addTagFilter(tag, where, params);
    return { where, params };
  }

  counts(tag?: string): ReviewCounts {
    const { where, params } = this.activeWhere(tag);
    const row = this.sqlite
      .prepare(
        `SELECT
           sum(c.state = 0) AS new_cards,
           sum(c.state IN (1, 3) AND c.due_at < ?) AS learning,
           sum(c.state = 2 AND c.due_at < ?) AS review
         FROM cards c JOIN entries e ON e.id = c.entry_id WHERE ${where.join(' AND ')}`,
      )
      .get(this.endOfToday(), this.endOfToday(), ...params) as {
      new_cards: number | null;
      learning: number | null;
      review: number | null;
    };
    const newRemaining = Math.max(0, this.settings().newPerDay - this.newIntroducedToday());
    const counts = {
      new: Math.min(row.new_cards ?? 0, newRemaining),
      learning: row.learning ?? 0,
      review: row.review ?? 0,
    };
    return { ...counts, total: counts.new + counts.learning + counts.review };
  }

  queue(tag?: string): ReviewQueue {
    const now = this.now();
    const counts = this.counts(tag);
    const { where, params } = this.activeWhere(tag);
    const base = `${SELECT_CARD} WHERE ${where.join(' AND ')}`;
    const learning = this.sqlite
      .prepare(`${base} AND c.state IN (1, 3) AND c.due_at <= ? ORDER BY c.due_at LIMIT ?`)
      .all(...params, now + LEARN_AHEAD_MS, QUEUE_SIZE) as CardRow[];
    const review = this.sqlite
      .prepare(`${base} AND c.state = 2 AND c.due_at < ? ORDER BY c.due_at LIMIT ?`)
      .all(...params, this.endOfToday(), QUEUE_SIZE) as CardRow[];
    const fresh = this.sqlite
      .prepare(`${base} AND c.state = 0 ORDER BY c.id LIMIT ?`)
      .all(...params, Math.min(counts.new, QUEUE_SIZE)) as CardRow[];
    const rows = [...learning, ...review, ...fresh].slice(0, QUEUE_SIZE);

    let nextLearningAt: string | null = null;
    if (rows.length === 0) {
      const next = this.sqlite
        .prepare(
          `SELECT min(c.due_at) AS due FROM cards c JOIN entries e ON e.id = c.entry_id
           WHERE ${where.join(' AND ')} AND c.state IN (1, 3) AND c.due_at < ?`,
        )
        .get(...params, this.endOfToday()) as { due: number | null };
      nextLearningAt = next.due === null ? null : new Date(next.due).toISOString();
    }
    return {
      counts,
      cards: rows.map((row) => ({ ...this.toCard(row), intervals: this.intervals(row, now) })),
      nextLearningAt,
    };
  }

  private fsrsCard(row: CardRow): FsrsCard {
    return {
      cardId: row.uid,
      state: row.state,
      scheduleStatus: row.schedule_status,
      dueAt: new Date(row.due_at),
      lastReviewAt: row.last_review_at === null ? null : new Date(row.last_review_at),
      stability: row.stability,
      stabilityFast: row.stability_fast,
      difficulty: row.difficulty,
      scheduledDays: row.scheduled_days,
      learningStep: row.learning_step,
      reps: row.reps,
      lapses: row.lapses,
    } as unknown as FsrsCard;
  }

  private intervals(row: CardRow, now: number): ReviewIntervals {
    const result: ReviewIntervals = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const { grade, card } of this.scheduler.preview({
      card: this.fsrsCard(row),
      now: new Date(now),
    })) {
      result[grade] = Math.max(0, (card.dueAt.getTime() - now) / DAY_MS);
    }
    return result;
  }

  answer(id: number, rating: ReviewRating, durationMs: number): Card {
    const row = this.row(id);
    if (row.suspended === 1) {
      throw new AppError(409, 'CONFLICT', 'La scheda è sospesa.');
    }
    const now = this.now();
    const card = this.scheduler.review({
      card: this.fsrsCard(row),
      grade: rating,
      now: new Date(now),
    }).card as unknown as FsrsCard;
    const previous = previousSchema.parse(row);
    this.sqlite.transaction(() => {
      this.sqlite
        .prepare(
          `UPDATE cards SET state = ?, schedule_status = ?, due_at = ?, last_review_at = ?,
             stability = ?, stability_fast = ?, difficulty = ?, scheduled_days = ?,
             learning_step = ?, reps = ?, lapses = ?, updated_at = ? WHERE id = ?`,
        )
        .run(
          card.state,
          card.scheduleStatus,
          card.dueAt.getTime(),
          card.lastReviewAt?.getTime() ?? now,
          card.stability,
          card.stabilityFast,
          card.difficulty,
          card.scheduledDays,
          card.learningStep,
          card.reps,
          card.lapses,
          now,
          id,
        );
      this.sqlite
        .prepare(
          `INSERT INTO card_reviews (card_id, rating, reviewed_at, local_date, duration_ms,
             previous_state, previous) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          rating,
          now,
          localDateOf(now),
          Math.min(durationMs, MAX_DURATION_MS),
          row.state,
          JSON.stringify(previous),
        );
    })();
    return this.get(id);
  }

  /** Undoes the last answer given today. */
  undo(): Card | null {
    const last = this.sqlite
      .prepare(
        `SELECT id, card_id, previous FROM card_reviews WHERE local_date = ?
         ORDER BY id DESC LIMIT 1`,
      )
      .get(this.today()) as { id: number; card_id: number; previous: string } | undefined;
    if (!last) return null;
    const previous = previousSchema.parse(JSON.parse(last.previous));
    this.sqlite.transaction(() => {
      this.sqlite
        .prepare(
          `UPDATE cards SET state = ?, schedule_status = ?, due_at = ?, last_review_at = ?,
             stability = ?, stability_fast = ?, difficulty = ?, scheduled_days = ?,
             learning_step = ?, reps = ?, lapses = ?, updated_at = ? WHERE id = ?`,
        )
        .run(
          previous.state,
          previous.schedule_status,
          previous.due_at,
          previous.last_review_at,
          previous.stability,
          previous.stability_fast,
          previous.difficulty,
          previous.scheduled_days,
          previous.learning_step,
          previous.reps,
          previous.lapses,
          this.now(),
          last.card_id,
        );
      this.sqlite.prepare('DELETE FROM card_reviews WHERE id = ?').run(last.id);
    })();
    return this.get(last.card_id);
  }

  // --- Statistics ---------------------------------------------------------------------------

  stats(): ReviewStats {
    const today = this.today();
    const byStateRows = this.sqlite
      .prepare(
        `SELECT c.state, count(*) AS n FROM cards c JOIN entries e ON e.id = c.entry_id
         WHERE e.deleted_at IS NULL AND c.suspended = 0 GROUP BY c.state`,
      )
      .all() as { state: number; n: number }[];
    const byState = { new: 0, learning: 0, review: 0, relearning: 0 };
    for (const row of byStateRows) {
      const state = CARD_STATES[row.state];
      if (state) byState[state] = row.n;
    }
    const suspended = (
      this.sqlite
        .prepare(
          `SELECT count(*) AS n FROM cards c JOIN entries e ON e.id = c.entry_id
           WHERE e.deleted_at IS NULL AND c.suspended = 1`,
        )
        .get() as { n: number }
    ).n;

    const historyFrom = addDays(today, -29);
    const perDay = new Map(
      (
        this.sqlite
          .prepare(
            `SELECT local_date, count(*) AS n FROM card_reviews WHERE local_date >= ?
             GROUP BY local_date`,
          )
          .all(historyFrom) as { local_date: string; n: number }[]
      ).map((row) => [row.local_date, row.n]),
    );
    const history = Array.from({ length: 30 }, (_, index) => {
      const date = addDays(historyFrom, index);
      return { date, count: perDay.get(date) ?? 0 };
    });

    const retentionRow = this.sqlite
      .prepare(
        `SELECT count(*) AS total, sum(rating > 1) AS remembered FROM card_reviews
         WHERE local_date >= ? AND previous_state = 2`,
      )
      .get(historyFrom) as { total: number; remembered: number | null };

    const forecast = Array.from({ length: 14 }, (_, index) => {
      const date = addDays(today, index);
      const end = fromRomeWallTime(addDays(date, 1), 0, 0);
      const start = index === 0 ? 0 : fromRomeWallTime(date, 0, 0);
      const { n } = this.sqlite
        .prepare(
          `SELECT count(*) AS n FROM cards c JOIN entries e ON e.id = c.entry_id
           WHERE e.deleted_at IS NULL AND c.suspended = 0 AND c.state <> 0
             AND c.due_at >= ? AND c.due_at < ?`,
        )
        .get(start, end) as { n: number };
      return { date, count: n };
    });

    return {
      totalCards: byState.new + byState.learning + byState.review + byState.relearning + suspended,
      byState,
      suspended,
      reviewedToday: perDay.get(today) ?? 0,
      retention:
        retentionRow.total === 0
          ? null
          : Math.round(((retentionRow.remembered ?? 0) / retentionRow.total) * 1000) / 10,
      history,
      forecast,
    };
  }
}

function buildScheduler(settings: ReviewSettings): Promise<Scheduler> {
  // The model is pinned: a future default would change the meaning of the stored state.
  return DefaultScheduler({
    version: 'FSRS-7',
    desiredRetention: settings.desiredRetention,
    enableFuzz: true,
  });
}
