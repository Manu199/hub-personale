import type { z } from 'zod';
import type {
  Bookmark,
  BookmarkList,
  bookmarkInputSchema,
  bookmarkListQuerySchema,
  bookmarkUpdateSchema,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import type { PagePreviewer } from '../../integrations/web/page-preview';
import { AppError } from '../../lib/errors';

type BookmarkInputData = z.output<typeof bookmarkInputSchema>;
type BookmarkUpdateData = z.output<typeof bookmarkUpdateSchema>;
type BookmarkQuery = z.output<typeof bookmarkListQuerySchema>;

interface BookmarkRow {
  id: number;
  url: string;
  title: string;
  description: string;
  site_name: string;
  has_image: number;
  tags: string;
  preview_failed: number;
  read_at: number | null;
  created_at: number;
}

const COLUMNS = `id, url, title, description, site_name, image IS NOT NULL AS has_image, tags,
  preview_failed, read_at, created_at`;

/** Rows moved by hand keep their place; those saved later go on top, newest first. */
const ORDER = 'ORDER BY position IS NOT NULL, position, created_at DESC, id DESC';

/** Lower-case, without accents: "Perché" matches "perche". */
function fold(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** "https://www.example.com/a" → "example.com" (title of a link whose page could not be read). */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Read-later links with tags and a "read" state. */
export class BookmarkService {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly previewer: PagePreviewer,
    private readonly now: () => number,
  ) {}

  private get sqlite() {
    return this.database.sqlite;
  }

  private toBookmark(row: BookmarkRow): Bookmark {
    return {
      id: row.id,
      url: row.url,
      title: row.title,
      description: row.description,
      siteName: row.site_name,
      hasImage: row.has_image === 1,
      tags: JSON.parse(row.tags) as string[],
      readAt: row.read_at === null ? null : new Date(row.read_at).toISOString(),
      createdAt: new Date(row.created_at).toISOString(),
      previewFailed: row.preview_failed === 1,
    };
  }

  private row(id: number): BookmarkRow {
    const row = this.sqlite.prepare(`SELECT ${COLUMNS} FROM bookmarks WHERE id = ?`).get(id) as
      BookmarkRow | undefined;
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Segnalibro non trovato.');
    return row;
  }

  get(id: number): Bookmark {
    return this.toBookmark(this.row(id));
  }

  list(query: BookmarkQuery): BookmarkList {
    const rows = this.sqlite
      .prepare(`SELECT ${COLUMNS} FROM bookmarks ${ORDER}`)
      .all() as BookmarkRow[];
    const all = rows.map((row) => this.toBookmark(row));
    const counts = new Map<string, number>();
    for (const bookmark of all) {
      for (const tag of bookmark.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    const tag = query.tag?.replace(/^#/, '').toLowerCase();
    const terms = fold(query.q ?? '')
      .split(/\s+/)
      .filter(Boolean);
    const bookmarks = all.filter((bookmark) => {
      if (query.status === 'unread' && bookmark.readAt !== null) return false;
      if (query.status === 'read' && bookmark.readAt === null) return false;
      if (tag && !bookmark.tags.some((item) => item === tag || item.startsWith(`${tag}/`))) {
        return false;
      }
      if (terms.length === 0) return true;
      const haystack = fold(
        `${bookmark.title} ${bookmark.description} ${bookmark.url} ${bookmark.siteName} ${bookmark.tags.join(' ')}`,
      );
      return terms.every((term) => haystack.includes(term));
    });
    return {
      bookmarks,
      tags: [...counts.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'it')),
      unread: all.filter((bookmark) => bookmark.readAt === null).length,
    };
  }

  /** Saves a link; the page is read now (a few seconds at most) for title and preview. */
  async create(input: BookmarkInputData): Promise<Bookmark> {
    const url = input.url.trim();
    const existing = this.sqlite.prepare('SELECT id FROM bookmarks WHERE url = ?').get(url) as
      { id: number } | undefined;
    if (existing) {
      throw new AppError(409, 'CONFLICT', 'Questo link è già tra i segnalibri.');
    }
    const preview = await this.previewer.preview(url);
    const now = this.now();
    // The page fetch takes time: another request may have saved the same link meanwhile.
    const result = this.sqlite
      .prepare(
        `INSERT INTO bookmarks (url, title, description, site_name, image, image_type, tags,
           preview_failed, read_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
         ON CONFLICT(url) DO NOTHING`,
      )
      .run(
        url,
        preview?.title ?? hostOf(url),
        preview?.description ?? '',
        preview?.siteName ?? hostOf(url),
        preview?.image?.data ?? null,
        preview?.image?.type ?? null,
        JSON.stringify(input.tags),
        preview === null ? 1 : 0,
        now,
        now,
      );
    if (result.changes === 0) {
      throw new AppError(409, 'CONFLICT', 'Questo link è già tra i segnalibri.');
    }
    return this.get(Number(result.lastInsertRowid));
  }

  update(id: number, update: BookmarkUpdateData): Bookmark {
    const row = this.row(id);
    const now = this.now();
    this.sqlite
      .prepare(
        `UPDATE bookmarks SET title = ?, description = ?, tags = ?, read_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        update.title ?? row.title,
        update.description ?? row.description,
        update.tags === undefined ? row.tags : JSON.stringify(update.tags),
        update.read === undefined ? row.read_at : update.read ? (row.read_at ?? now) : null,
        now,
        id,
      );
    return this.get(id);
  }

  /** Reads the page again (it was offline, or it changed). */
  async refresh(id: number): Promise<Bookmark> {
    const row = this.row(id);
    const preview = await this.previewer.preview(row.url);
    if (preview === null) {
      this.sqlite
        .prepare('UPDATE bookmarks SET preview_failed = 1, updated_at = ? WHERE id = ?')
        .run(this.now(), id);
      throw new AppError(
        502,
        'SERVICE_UNAVAILABLE',
        'Non riesco a leggere la pagina: il sito non risponde, blocca le letture automatiche oppure è nella rete di casa.',
      );
    }
    this.sqlite
      .prepare(
        `UPDATE bookmarks SET title = ?, description = ?, site_name = ?, image = ?, image_type = ?,
           preview_failed = 0, updated_at = ? WHERE id = ?`,
      )
      .run(
        preview.title ?? row.title,
        preview.description ?? row.description,
        preview.siteName ?? row.site_name,
        preview.image?.data ?? null,
        preview.image?.type ?? null,
        this.now(),
        id,
      );
    return this.get(id);
  }

  delete(id: number): void {
    const result = this.sqlite.prepare('DELETE FROM bookmarks WHERE id = ?').run(id);
    if (result.changes === 0) throw new AppError(404, 'NOT_FOUND', 'Segnalibro non trovato.');
  }

  image(id: number): { data: Buffer; type: string } {
    const row = this.sqlite
      .prepare('SELECT image, image_type FROM bookmarks WHERE id = ?')
      .get(id) as { image: Buffer | null; image_type: string | null } | undefined;
    if (!row?.image || !row.image_type) {
      throw new AppError(404, 'NOT_FOUND', 'Questo segnalibro non ha un’anteprima.');
    }
    return { data: row.image, type: row.image_type };
  }

  reorder(ids: readonly number[]): void {
    const update = this.sqlite.prepare('UPDATE bookmarks SET position = ? WHERE id = ?');
    this.sqlite.transaction(() => {
      ids.forEach((id, index) => update.run(index, id));
    })();
  }

  /** Home widget: how many are waiting and the latest few. */
  unread(limit: number): { unread: number; latest: { id: number; title: string; url: string }[] } {
    const count = this.sqlite
      .prepare('SELECT COUNT(*) AS n FROM bookmarks WHERE read_at IS NULL')
      .get() as { n: number };
    const latest = this.sqlite
      .prepare(
        `SELECT id, title, url FROM bookmarks WHERE read_at IS NULL
         ${ORDER} LIMIT ?`,
      )
      .all(limit) as { id: number; title: string; url: string }[];
    return { unread: count.n, latest };
  }

  /** Global search: title, description, address and tags. */
  search(q: string, limit: number): { id: number; title: string; url: string; read: boolean }[] {
    return this.list({ status: 'all', q })
      .bookmarks.slice(0, limit)
      .map((bookmark) => ({
        id: bookmark.id,
        title: bookmark.title,
        url: bookmark.url,
        read: bookmark.readAt !== null,
      }));
  }
}
