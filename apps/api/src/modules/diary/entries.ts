import { z } from 'zod';
import {
  extractHashtags,
  extractWikiLinks,
  normalizeTag,
  normalizeTitle,
  plainExcerpt,
  type EntryDetail,
  type EntryFilter,
  type EntryPage,
  type EntrySummary,
  type OnThisDayEntry,
  type Heatmap,
  type SavedFilter,
  type TagSummary,
  type entryInputSchema,
  type entryListQuerySchema,
  type entryUpdateSchema,
  entryFilterSchema,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { seal, unseal } from '../../lib/crypto';
import { AppError } from '../../lib/errors';
import { uuidv7 } from '../../lib/ids';
import { localDateOf } from '../../lib/time';
import type { CategoryService } from './categories';
import { buildFtsQuery, highlightSnippet, matchesAllTerms } from './search-query';
import type { VaultService } from './vault';

export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const TAG_SEPARATOR = '\u001f';
const PRIVATE_SEARCH_LIMIT = 20;

type EntryInputData = z.output<typeof entryInputSchema>;
type EntryUpdateData = z.output<typeof entryUpdateSchema>;
type ListQuery = z.output<typeof entryListQuerySchema>;

export interface EntryRow {
  id: number;
  uid: string;
  title: string | null;
  body: string | null;
  title_key: string | null;
  occurred_at: number;
  local_date: string;
  category_id: number;
  is_important: number;
  is_pinned: number;
  needs_review: number;
  is_private: number;
  enc_payload: string | null;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  tags: string | null;
  manual_tags: string | null;
  snippet?: string | null;
}

/** Everything needed to (re)write an entry; used by the API and by the importer. */
export interface EntryWrite {
  uid: string;
  title: string | null;
  body: string;
  occurredAt: number;
  categoryId: number;
  important: boolean;
  pinned: boolean;
  review: boolean;
  isPrivate: boolean;
  manualTags: string[];
  createdAt: number;
  updatedAt: number;
  /** For private entries: either the data key (to encrypt) or an already sealed payload. */
  dek?: Buffer;
  sealedPayload?: string;
}

const privatePayloadSchema = z.object({ title: z.string().nullable(), body: z.string() });

/** Context bound to the ciphertext: a sealed payload cannot be moved onto another entry. */
export function entrySealContext(uid: string): string {
  return `qg:entry:${uid}`;
}

const SELECT_ENTRY = `
  SELECT e.*,
    (SELECT group_concat(path, char(31)) FROM (
      SELECT DISTINCT t.path FROM entry_tags et JOIN tags t ON t.id = et.tag_id
      WHERE et.entry_id = e.id ORDER BY t.path)) AS tags,
    (SELECT group_concat(path, char(31)) FROM (
      SELECT t.path FROM entry_tags et JOIN tags t ON t.id = et.tag_id
      WHERE et.entry_id = e.id AND et.source = 'manual' ORDER BY t.path)) AS manual_tags`;

function splitTags(value: string | null): string[] {
  return value ? value.split(TAG_SEPARATOR) : [];
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export class EntryService {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly vault: VaultService,
    private readonly categories: CategoryService,
    private readonly now: () => number,
  ) {}

  private get sqlite() {
    return this.database.sqlite;
  }

  // --- Writes -------------------------------------------------------------------------------

  create(input: EntryInputData, sessionId: string): EntryDetail {
    this.categories.get(input.categoryId);
    const now = this.now();
    const uid = uuidv7(now);
    this.write(null, {
      uid,
      title: input.title,
      body: input.body,
      occurredAt: Date.parse(input.occurredAt),
      categoryId: input.categoryId,
      important: input.important,
      pinned: input.pinned,
      review: input.review,
      isPrivate: input.private,
      manualTags: input.tags,
      createdAt: now,
      updatedAt: now,
      ...(input.private ? { dek: this.vault.requireKey(sessionId) } : {}),
    });
    return this.get(uid, sessionId);
  }

  update(uid: string, input: EntryUpdateData, sessionId: string): EntryDetail {
    const row = this.requireRow(uid);
    if (row.deleted_at !== null) {
      throw new AppError(409, 'CONFLICT', 'La voce è nel cestino: ripristinala per modificarla.');
    }
    if (Date.parse(input.expectedUpdatedAt) !== row.updated_at) {
      throw new AppError(
        409,
        'CONFLICT',
        'La voce è stata modificata nel frattempo (forse da un altro dispositivo). Ricaricala prima di salvare.',
      );
    }
    this.categories.get(input.categoryId);
    // Touching a private entry, or making one private, needs the key.
    const needsKey = input.private || row.is_private === 1;
    const dek = needsKey ? this.vault.requireKey(sessionId) : undefined;
    this.write(row.id, {
      uid,
      title: input.title,
      body: input.body,
      occurredAt: Date.parse(input.occurredAt),
      categoryId: input.categoryId,
      important: input.important,
      pinned: input.pinned,
      review: input.review,
      isPrivate: input.private,
      manualTags: input.tags,
      createdAt: row.created_at,
      // Strictly increasing, so two saves in the same millisecond still conflict correctly.
      updatedAt: Math.max(this.now(), row.updated_at + 1),
      ...(dek ? { dek } : {}),
    });
    return this.get(uid, sessionId);
  }

  /** Inserts (id null) or rewrites an entry with its tags and links, in one transaction. */
  write(id: number | null, data: EntryWrite): number {
    const title = data.title?.trim() ? data.title.trim() : null;
    let encPayload: string | null = null;
    if (data.isPrivate) {
      if (data.sealedPayload) encPayload = data.sealedPayload;
      else if (data.dek) {
        encPayload = seal(
          JSON.stringify({ title, body: data.body }),
          data.dek,
          entrySealContext(data.uid),
        );
      } else throw new Error('private entry without key or sealed payload');
    }
    const values = {
      uid: data.uid,
      title: data.isPrivate ? null : title,
      body: data.isPrivate ? null : data.body,
      title_key: !data.isPrivate && title ? normalizeTitle(title) : null,
      occurred_at: data.occurredAt,
      local_date: localDateOf(data.occurredAt),
      category_id: data.categoryId,
      is_important: data.important ? 1 : 0,
      is_pinned: data.pinned ? 1 : 0,
      needs_review: data.review ? 1 : 0,
      is_private: data.isPrivate ? 1 : 0,
      enc_payload: encPayload,
      created_at: data.createdAt,
      updated_at: data.updatedAt,
    };

    return this.sqlite.transaction(() => {
      let entryId: number;
      if (id === null) {
        const result = this.sqlite
          .prepare(
            `INSERT INTO entries (uid, title, body, title_key, occurred_at, local_date, category_id,
               is_important, is_pinned, needs_review, is_private, enc_payload, created_at, updated_at)
             VALUES (@uid, @title, @body, @title_key, @occurred_at, @local_date, @category_id,
               @is_important, @is_pinned, @needs_review, @is_private, @enc_payload, @created_at, @updated_at)`,
          )
          .run(values);
        entryId = Number(result.lastInsertRowid);
      } else {
        entryId = id;
        if (data.isPrivate) this.dropPlainCopies(id);
        this.sqlite
          .prepare(
            `UPDATE entries SET title = @title, body = @body, title_key = @title_key,
               occurred_at = @occurred_at, local_date = @local_date, category_id = @category_id,
               is_important = @is_important, is_pinned = @is_pinned, needs_review = @needs_review,
               is_private = @is_private, enc_payload = @enc_payload, updated_at = @updated_at
             WHERE id = @id`,
          )
          .run({ ...values, id });
      }

      // Hashtags and [[links]] of private entries are never extracted: they would be in clear.
      const inlineTags = data.isPrivate ? [] : extractHashtags(data.body);
      const links = data.isPrivate ? [] : extractWikiLinks(data.body);
      this.replaceTags(entryId, inlineTags, data.manualTags);
      this.sqlite.prepare('DELETE FROM entry_links WHERE entry_id = ?').run(entryId);
      const insertLink = this.sqlite.prepare(
        'INSERT INTO entry_links (entry_id, target_key, target_title) VALUES (?, ?, ?)',
      );
      for (const link of links) insertLink.run(entryId, normalizeTitle(link), link);
      this.pruneTags();
      return entryId;
    })();
  }

  /**
   * What was made from an entry while it was public would stay readable: its review cards and
   * unfinished uploads go. Files already on Nextcloud cannot be encrypted in place, so they must
   * be removed (and attached again) before the entry becomes private.
   */
  private dropPlainCopies(entryId: number): void {
    const { files } = this.sqlite
      .prepare(
        `SELECT count(*) AS files FROM attachments a JOIN entries e ON e.id = a.entry_id
         WHERE e.id = ? AND e.is_private = 0 AND a.encrypted = 0`,
      )
      .get(entryId) as { files: number };
    if (files > 0) {
      throw new AppError(
        400,
        'BAD_REQUEST',
        'Questa voce ha allegati non cifrati: eliminali, rendi privata la voce e poi allegali di nuovo.',
      );
    }
    this.sqlite.prepare('DELETE FROM cards WHERE entry_id = ?').run(entryId);
    this.sqlite
      .prepare(
        "UPDATE uploads SET status = 'aborted', updated_at = ? WHERE entry_id = ? AND encrypted = 0 AND status = 'active'",
      )
      .run(this.now(), entryId);
  }

  private replaceTags(entryId: number, inline: string[], manual: string[]): void {
    this.sqlite.prepare('DELETE FROM entry_tags WHERE entry_id = ?').run(entryId);
    const upsert = this.sqlite.prepare(
      'INSERT INTO tags (path) VALUES (?) ON CONFLICT(path) DO NOTHING',
    );
    const find = this.sqlite.prepare('SELECT id FROM tags WHERE path = ?');
    const link = this.sqlite.prepare(
      'INSERT OR IGNORE INTO entry_tags (entry_id, tag_id, source) VALUES (?, ?, ?)',
    );
    for (const [source, list] of [
      ['inline', inline],
      ['manual', manual],
    ] as const) {
      for (const path of list) {
        upsert.run(path);
        const { id } = find.get(path) as { id: number };
        link.run(entryId, id, source);
      }
    }
  }

  private pruneTags(): void {
    this.sqlite
      .prepare(
        'DELETE FROM tags WHERE NOT EXISTS (SELECT 1 FROM entry_tags WHERE tag_id = tags.id)',
      )
      .run();
  }

  // --- Trash --------------------------------------------------------------------------------

  moveToTrash(uid: string): void {
    const row = this.requireRow(uid);
    if (row.deleted_at !== null) return;
    this.sqlite.prepare('UPDATE entries SET deleted_at = ? WHERE id = ?').run(this.now(), row.id);
  }

  restore(uid: string): void {
    const row = this.requireRow(uid);
    this.sqlite.prepare('UPDATE entries SET deleted_at = NULL WHERE id = ?').run(row.id);
  }

  /** Deletes for good; only entries already in the trash. */
  purge(uid: string): void {
    const row = this.requireRow(uid);
    if (row.deleted_at === null) {
      throw new AppError(409, 'CONFLICT', 'Sposta prima la voce nel cestino.');
    }
    this.sqlite.transaction(() => {
      this.sqlite.prepare('DELETE FROM entries WHERE id = ?').run(row.id);
      this.pruneTags();
    })();
    this.onPurged?.([row.uid]);
  }

  /** Called with the uids of entries deleted for good (their attachments go too). */
  onPurged: ((uids: string[]) => void) | null = null;

  emptyTrash(olderThan?: number): number {
    const uids = (
      olderThan === undefined
        ? this.sqlite.prepare('SELECT uid FROM entries WHERE deleted_at IS NOT NULL').all()
        : this.sqlite.prepare('SELECT uid FROM entries WHERE deleted_at < ?').all(olderThan)
    ) as { uid: string }[];
    const deleted = this.sqlite.transaction(() => {
      const result =
        olderThan === undefined
          ? this.sqlite.prepare('DELETE FROM entries WHERE deleted_at IS NOT NULL').run()
          : this.sqlite.prepare('DELETE FROM entries WHERE deleted_at < ?').run(olderThan);
      this.pruneTags();
      return result.changes;
    })();
    if (uids.length > 0) this.onPurged?.(uids.map((row) => row.uid));
    return deleted;
  }

  /** Housekeeping: the trash keeps entries for 30 days. */
  purgeExpiredTrash(): number {
    return this.emptyTrash(this.now() - TRASH_RETENTION_MS);
  }

  // --- Reads --------------------------------------------------------------------------------

  /** Every entry outside the trash, oldest first (for the export). */
  allRows(): EntryRow[] {
    return this.sqlite
      .prepare(
        `${SELECT_ENTRY} FROM entries e WHERE e.deleted_at IS NULL ORDER BY e.occurred_at, e.id`,
      )
      .all() as EntryRow[];
  }

  /** Brings an entry back from the trash without touching its content (used by the importer). */
  undelete(id: number): void {
    this.sqlite.prepare('UPDATE entries SET deleted_at = NULL WHERE id = ?').run(id);
  }

  findRow(uid: string): EntryRow | undefined {
    return this.sqlite.prepare(`${SELECT_ENTRY} FROM entries e WHERE e.uid = ?`).get(uid) as
      EntryRow | undefined;
  }

  private requireRow(uid: string): EntryRow {
    const row = this.findRow(uid);
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Voce non trovata.');
    return row;
  }

  /** Title and body of a row, decrypting private entries when the key is available. */
  readContent(row: EntryRow, dek: Buffer | null): { title: string | null; body: string } | null {
    if (row.is_private === 0) return { title: row.title, body: row.body ?? '' };
    if (!dek || !row.enc_payload) return null;
    return privatePayloadSchema.parse(
      JSON.parse(unseal(row.enc_payload, dek, entrySealContext(row.uid))),
    );
  }

  private toSummary(row: EntryRow, dek: Buffer | null): EntrySummary {
    const content = this.readContent(row, dek);
    const excerpt = content ? plainExcerpt(content.body) : null;
    return {
      id: row.uid,
      title: content?.title ?? null,
      excerpt: excerpt === '' ? null : excerpt,
      occurredAt: new Date(row.occurred_at).toISOString(),
      localDate: row.local_date,
      categoryId: row.category_id,
      tags: splitTags(row.tags),
      important: row.is_important === 1,
      pinned: row.is_pinned === 1,
      review: row.needs_review === 1,
      private: row.is_private === 1,
      locked: row.is_private === 1 && content === null,
      deletedAt: row.deleted_at === null ? null : new Date(row.deleted_at).toISOString(),
      // FTS5 snippets are raw Markdown: show them as plain text (the highlight markers survive).
      snippet: row.snippet ? plainExcerpt(row.snippet, 1000) : null,
    };
  }

  get(uid: string, sessionId: string): EntryDetail {
    const row = this.requireRow(uid);
    const dek = row.is_private === 1 ? this.vault.key(sessionId) : null;
    const summary = this.toSummary(row, dek);
    const content = this.readContent(row, dek);

    const linkTargets = this.sqlite.prepare(
      `SELECT uid, title, occurred_at FROM entries
       WHERE title_key = ? AND deleted_at IS NULL AND id != ? ORDER BY occurred_at DESC`,
    );
    const toLink = (link: { uid: string; title: string | null; occurred_at: number }) => ({
      id: link.uid,
      title: link.title,
      occurredAt: new Date(link.occurred_at).toISOString(),
    });
    const writtenLinks =
      row.is_private === 1
        ? content
          ? extractWikiLinks(content.body)
          : []
        : (
            this.sqlite
              .prepare('SELECT target_title FROM entry_links WHERE entry_id = ? ORDER BY rowid')
              .all(row.id) as { target_title: string }[]
          ).map((link) => link.target_title);
    const links = writtenLinks.map((title) => ({
      title,
      targets: (
        linkTargets.all(normalizeTitle(title), row.id) as {
          uid: string;
          title: string | null;
          occurred_at: number;
        }[]
      ).map(toLink),
    }));
    const backlinks =
      row.title_key === null
        ? []
        : (
            this.sqlite
              .prepare(
                `SELECT e.uid, e.title, e.occurred_at FROM entry_links l
                 JOIN entries e ON e.id = l.entry_id
                 WHERE l.target_key = ? AND e.deleted_at IS NULL AND e.id != ?
                 ORDER BY e.occurred_at DESC`,
              )
              .all(row.title_key, row.id) as {
              uid: string;
              title: string | null;
              occurred_at: number;
            }[]
          ).map(toLink);

    return {
      ...summary,
      body: content?.body ?? null,
      manualTags: splitTags(row.manual_tags),
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
      backlinks,
      links,
    };
  }

  /** Timeline (keyset pagination) or search results (ranked, offset pagination). */
  list(query: ListQuery, sessionId: string): EntryPage {
    const dek = this.vault.key(sessionId);
    const where: string[] = [query.trash ? 'e.deleted_at IS NOT NULL' : 'e.deleted_at IS NULL'];
    const params: unknown[] = [];
    this.applyFilters(query, where, params);

    const fts = query.q ? buildFtsQuery(query.q) : null;
    if (fts !== null && query.q) {
      const offset = query.cursor?.startsWith('o:') ? Number(query.cursor.slice(2)) || 0 : 0;
      const rows = this.sqlite
        .prepare(
          `${SELECT_ENTRY}, snippet(entries_fts, -1, char(1), char(2), '…', 16) AS snippet
           FROM entries_fts JOIN entries e ON e.id = entries_fts.rowid
           WHERE entries_fts MATCH ? AND ${where.join(' AND ')}
           ORDER BY bm25(entries_fts, 4.0, 1.0), e.occurred_at DESC
           LIMIT ? OFFSET ?`,
        )
        .all(fts, ...params, query.limit + 1, offset) as EntryRow[];
      const page = rows.slice(0, query.limit).map((row) => this.toSummary(row, dek));
      // Private entries are not in the index: search them in memory when the vault is open.
      const privateHits =
        offset === 0 && dek ? this.searchPrivate(query.q, where, params, dek) : [];
      return {
        entries: [...privateHits, ...page],
        nextCursor: rows.length > query.limit ? `o:${String(offset + query.limit)}` : null,
      };
    }

    const cursor = decodeKeyset(query.cursor);
    if (cursor) {
      where.push('(e.occurred_at < ? OR (e.occurred_at = ? AND e.id < ?))');
      params.push(cursor.occurredAt, cursor.occurredAt, cursor.id);
    }
    const rows = this.sqlite
      .prepare(
        `${SELECT_ENTRY} FROM entries e WHERE ${where.join(' AND ')}
         ORDER BY e.occurred_at DESC, e.id DESC LIMIT ?`,
      )
      .all(...params, query.limit + 1) as EntryRow[];
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      entries: page.map((row) => this.toSummary(row, dek)),
      nextCursor:
        rows.length > query.limit && last
          ? `k:${String(last.occurred_at)}:${String(last.id)}`
          : null,
    };
  }

  private applyFilters(filter: EntryFilter, where: string[], params: unknown[]): void {
    if (filter.categoryId !== undefined) {
      where.push('e.category_id = ?');
      params.push(filter.categoryId);
    }
    if (filter.tag) {
      const tag = normalizeTag(filter.tag);
      if (tag === null) throw new AppError(400, 'BAD_REQUEST', 'Tag non valido.');
      // A tag includes its children: #scuola also finds #scuola/reti.
      where.push(
        `EXISTS (SELECT 1 FROM entry_tags et JOIN tags t ON t.id = et.tag_id
          WHERE et.entry_id = e.id AND (t.path = ? OR t.path LIKE ? ESCAPE '\\'))`,
      );
      params.push(tag, `${escapeLike(tag)}/%`);
    }
    const flagColumns = {
      important: 'is_important',
      pinned: 'is_pinned',
      review: 'needs_review',
      private: 'is_private',
    } as const;
    if (filter.flag) where.push(`e.${flagColumns[filter.flag]} = 1`);
    if (filter.from) {
      where.push('e.local_date >= ?');
      params.push(filter.from);
    }
    if (filter.to) {
      where.push('e.local_date <= ?');
      params.push(filter.to);
    }
  }

  private searchPrivate(
    q: string,
    where: string[],
    params: unknown[],
    dek: Buffer,
  ): EntrySummary[] {
    const rows = this.sqlite
      .prepare(
        `${SELECT_ENTRY} FROM entries e WHERE e.is_private = 1 AND ${where.join(' AND ')}
         ORDER BY e.occurred_at DESC`,
      )
      .all(...params) as EntryRow[];
    const hits: EntrySummary[] = [];
    for (const row of rows) {
      const content = this.readContent(row, dek);
      if (!content) continue;
      const text = `${content.title ?? ''}\n${content.body}`;
      if (!matchesAllTerms(text, q)) continue;
      hits.push({ ...this.toSummary(row, dek), snippet: highlightSnippet(text, q) });
      if (hits.length >= PRIVATE_SEARCH_LIMIT) break;
    }
    return hits;
  }

  /** Every tag in use (outside the trash) with how many entries carry it. */
  tags(): TagSummary[] {
    return (
      this.sqlite
        .prepare(
          `SELECT t.path, count(DISTINCT et.entry_id) AS count FROM tags t
           JOIN entry_tags et ON et.tag_id = t.id
           JOIN entries e ON e.id = et.entry_id AND e.deleted_at IS NULL
           GROUP BY t.path ORDER BY t.path`,
        )
        .all() as { path: string; count: number }[]
    ).map((row) => ({ path: row.path, count: row.count }));
  }

  /** Titles for [[link]] autocompletion. */
  titles(q: string): { id: string; title: string }[] {
    const key = `%${escapeLike(normalizeTitle(q))}%`;
    return (
      this.sqlite
        .prepare(
          `SELECT uid, title FROM entries WHERE deleted_at IS NULL AND title_key LIKE ? ESCAPE '\\'
           ORDER BY occurred_at DESC LIMIT 10`,
        )
        .all(key) as { uid: string; title: string }[]
    ).map((row) => ({ id: row.uid, title: row.title }));
  }

  heatmap(from: string, to: string): Heatmap {
    const days = this.sqlite
      .prepare(
        `SELECT local_date AS date, count(*) AS count FROM entries
         WHERE deleted_at IS NULL AND local_date BETWEEN ? AND ?
         GROUP BY local_date ORDER BY local_date`,
      )
      .all(from, to) as { date: string; count: number }[];
    return { days };
  }

  // --- Saved filters ------------------------------------------------------------------------

  /**
   * "Un anno fa oggi": entries written on this calendar day in previous years, newest first.
   * On 28 February of a non-leap year, entries of a 29 February are included too.
   */
  onThisDay(today: string, sessionId: string, limit = 10): OnThisDayEntry[] {
    const monthDay = today.slice(5);
    const year = Number(today.slice(0, 4));
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const days = monthDay === '02-28' && !leap ? ['02-28', '02-29'] : [monthDay];
    const rows = this.sqlite
      .prepare(
        `${SELECT_ENTRY} FROM entries e
         WHERE e.deleted_at IS NULL AND substr(e.local_date, 6) IN (${days.map(() => '?').join(',')})
           AND e.local_date < ?
         ORDER BY e.occurred_at DESC LIMIT ?`,
      )
      .all(...days, `${today.slice(0, 4)}-01-01`, limit) as EntryRow[];
    const dek = this.vault.key(sessionId);
    return rows.map((row) => {
      const summary = this.toSummary(row, dek);
      return {
        id: summary.id,
        title: summary.title,
        excerpt: summary.excerpt,
        occurredAt: summary.occurredAt,
        categoryId: summary.categoryId,
        yearsAgo: year - Number(row.local_date.slice(0, 4)),
        locked: summary.locked,
      };
    });
  }

  savedFilters(): SavedFilter[] {
    return (
      this.sqlite
        .prepare('SELECT id, name, filter FROM saved_filters ORDER BY sort_order, id')
        .all() as { id: number; name: string; filter: string }[]
    ).map((row) => ({
      id: row.id,
      name: row.name,
      filter: entryFilterSchema.parse(JSON.parse(row.filter)),
    }));
  }

  saveFilter(name: string, filter: EntryFilter): SavedFilter {
    const next = this.sqlite
      .prepare('SELECT coalesce(max(sort_order) + 1, 0) AS n FROM saved_filters')
      .get() as { n: number };
    const result = this.sqlite
      .prepare(
        'INSERT INTO saved_filters (name, filter, sort_order, created_at) VALUES (?, ?, ?, ?)',
      )
      .run(name, JSON.stringify(filter), next.n, this.now());
    return { id: Number(result.lastInsertRowid), name, filter };
  }

  deleteFilter(id: number): void {
    const result = this.sqlite.prepare('DELETE FROM saved_filters WHERE id = ?').run(id);
    if (result.changes === 0) throw new AppError(404, 'NOT_FOUND', 'Filtro non trovato.');
  }
}

function decodeKeyset(cursor: string | undefined): { occurredAt: number; id: number } | null {
  const match = cursor?.match(/^k:(-?\d+):(\d+)$/);
  if (!match) return null;
  return { occurredAt: Number(match[1]), id: Number(match[2]) };
}
