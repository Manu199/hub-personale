import type { FastifyBaseLogger } from 'fastify';
import {
  entryListQuerySchema,
  parentOf,
  SEARCH_LIMIT_PER_GROUP,
  type GlobalSearchResults,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { isoInRome, localDateOf } from '../../lib/time';
import type { BookmarkService } from '../bookmarks/service';
import type { EventService } from '../calendar/events';
import type { EntryService } from '../diary/entries';
import type { DriveService } from '../drive/service';

export interface SearchDeps {
  database: DatabaseHandle;
  entries: EntryService;
  events: EventService;
  drive: DriveService;
  bookmarks: BookmarkService;
  log: FastifyBaseLogger;
  now: () => number;
}

/** Nextcloud gets this long; past it the other results are shown without files. */
const FILES_TIMEOUT_MS = 4000;
const YEAR_MS = 366 * 86_400_000;

/** `%`, `_` and `\` are literal in a LIKE pattern written with ESCAPE '\'. */
function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/** Ctrl+K: diary, calendar, to-do, Drive files and bookmarks in one request. */
export class SearchService {
  constructor(private readonly deps: SearchDeps) {}

  private get sqlite() {
    return this.deps.database.sqlite;
  }

  async search(q: string, sessionId: string): Promise<GlobalSearchResults> {
    const limit = SEARCH_LIMIT_PER_GROUP;
    // Nextcloud is the slow part: start it first, collect it last.
    const files = this.files(q, limit);
    const entries = this.deps.entries
      .list(entryListQuerySchema.parse({ q, limit }), sessionId)
      .entries.map((entry) => ({
        id: entry.id,
        title: entry.title,
        snippet: entry.snippet,
        occurredAt: entry.occurredAt,
        locked: entry.locked,
      }));
    return {
      entries,
      events: this.events(q, limit),
      tasks: this.tasks(q, limit),
      files: await files,
      bookmarks: this.deps.bookmarks.search(q, limit),
    };
  }

  private events(q: string, limit: number): GlobalSearchResults['events'] {
    const rows = this.sqlite
      .prepare(
        `SELECT uid, title, rrule, all_day, start_at, start_date, span_start FROM events
         WHERE deleted_at IS NULL AND (title LIKE ? ESCAPE '\\' OR location LIKE ? ESCAPE '\\')
         ORDER BY span_start DESC LIMIT 50`,
      )
      .all(likePattern(q), likePattern(q)) as {
      uid: string;
      title: string;
      rrule: string | null;
      all_day: number;
      start_at: number | null;
      start_date: string | null;
      span_start: number;
    }[];
    if (rows.length === 0) return [];

    // Recurring events: show the next occurrence within a year.
    const now = this.deps.now();
    const next = new Map<string, { start: string; allDay: boolean }>();
    if (rows.some((row) => row.rrule !== null)) {
      const uids = new Set(rows.filter((row) => row.rrule !== null).map((row) => row.uid));
      for (const occurrence of this.deps.events.occurrencesBetween(now, now + YEAR_MS)) {
        const view = this.deps.events.toOccurrence(occurrence);
        if (uids.has(view.uid) && !next.has(view.uid)) {
          next.set(view.uid, { start: view.start, allDay: view.allDay });
        }
      }
    }

    const results = rows.map((row) => {
      const upcoming = next.get(row.uid);
      let date: string;
      let time: string | null;
      if (upcoming) {
        date = upcoming.allDay ? upcoming.start : localDateOf(Date.parse(upcoming.start));
        time = upcoming.allDay ? null : isoInRome(Date.parse(upcoming.start)).slice(11, 16);
      } else if (row.all_day === 1) {
        date = row.start_date ?? localDateOf(row.span_start);
        time = null;
      } else {
        const start = row.start_at ?? row.span_start;
        date = localDateOf(start);
        time = isoInRome(start).slice(11, 16);
      }
      return { uid: row.uid, title: row.title, date, time, recurring: row.rrule !== null };
    });
    // Upcoming ones first (soonest first), then past ones (latest first).
    const today = localDateOf(now);
    return results
      .sort((a, b) => {
        const aFuture = a.date >= today;
        const bFuture = b.date >= today;
        if (aFuture !== bFuture) return aFuture ? -1 : 1;
        return aFuture ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
      })
      .slice(0, limit);
  }

  private tasks(q: string, limit: number): GlobalSearchResults['tasks'] {
    const rows = this.sqlite
      .prepare(
        `SELECT uid, title, completed_at, due_date, due_at FROM tasks
         WHERE deleted_at IS NULL AND (title LIKE ? ESCAPE '\\' OR notes LIKE ? ESCAPE '\\')
         ORDER BY completed_at IS NOT NULL, COALESCE(due_at, updated_at) DESC LIMIT ?`,
      )
      .all(likePattern(q), likePattern(q), limit) as {
      uid: string;
      title: string;
      completed_at: number | null;
      due_date: string | null;
      due_at: number | null;
    }[];
    return rows.map((row) => ({
      uid: row.uid,
      title: row.title,
      done: row.completed_at !== null,
      dueDate: row.due_date ?? (row.due_at === null ? null : localDateOf(row.due_at)),
    }));
  }

  private async files(q: string, limit: number): Promise<GlobalSearchResults['files']> {
    if (!this.deps.drive.configured) return { available: false, items: [] };
    let timer: NodeJS.Timeout | undefined;
    try {
      const entries = await Promise.race([
        this.deps.drive.client.search(q, limit),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => {
            resolve(null);
          }, FILES_TIMEOUT_MS);
        }),
      ]);
      if (entries === null) return { available: false, items: [] };
      return {
        available: true,
        items: entries.map((entry) => ({
          path: entry.path,
          name: entry.name,
          kind: entry.kind,
          folder: entry.kind === 'folder' ? entry.path : parentOf(entry.path),
        })),
      };
    } catch (error) {
      this.deps.log.warn({ err: error }, 'file search failed');
      return { available: false, items: [] };
    } finally {
      clearTimeout(timer);
    }
  }
}
