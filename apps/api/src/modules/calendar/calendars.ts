import type { Calendar, CalendarInput } from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { AppError } from '../../lib/errors';

interface CalendarRow {
  id: number;
  name: string;
  color: string;
  sort_order: number;
  event_count: number;
}

const NAME_TAKEN = 'Esiste già un calendario con questo nome.';

/** The user's calendars (colour groups for events). */
export class CalendarService {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly now: () => number,
  ) {}

  private get sqlite() {
    return this.database.sqlite;
  }

  list(): Calendar[] {
    const rows = this.sqlite
      .prepare(
        `SELECT c.*, (SELECT count(*) FROM events e WHERE e.calendar_id = c.id AND e.deleted_at IS NULL) AS event_count
         FROM calendars c ORDER BY c.sort_order, c.id`,
      )
      .all() as CalendarRow[];
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      color: row.color,
      sortOrder: row.sort_order,
      eventCount: row.event_count,
    }));
  }

  get(id: number): Calendar {
    const calendar = this.list().find((item) => item.id === id);
    if (!calendar) throw new AppError(404, 'NOT_FOUND', 'Calendario non trovato.');
    return calendar;
  }

  private nameTaken(name: string, except?: number): boolean {
    return this.list().some(
      (item) => item.id !== except && item.name.toLowerCase() === name.trim().toLowerCase(),
    );
  }

  create(input: CalendarInput): Calendar {
    if (this.nameTaken(input.name)) throw new AppError(409, 'CONFLICT', NAME_TAKEN);
    const now = this.now();
    const next = this.sqlite
      .prepare('SELECT coalesce(max(sort_order) + 1, 0) AS n FROM calendars')
      .get() as { n: number };
    const result = this.sqlite
      .prepare(
        `INSERT INTO calendars (name, color, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`,
      )
      .run(input.name, input.color, next.n, now, now);
    return this.get(Number(result.lastInsertRowid));
  }

  update(id: number, input: CalendarInput): Calendar {
    this.get(id);
    if (this.nameTaken(input.name, id)) throw new AppError(409, 'CONFLICT', NAME_TAKEN);
    this.sqlite
      .prepare('UPDATE calendars SET name = ?, color = ?, updated_at = ? WHERE id = ?')
      .run(input.name, input.color, this.now(), id);
    return this.get(id);
  }

  reorder(ids: number[]): Calendar[] {
    const existing = this.list().map((calendar) => calendar.id);
    const same =
      ids.length === existing.length &&
      new Set(ids).size === ids.length &&
      ids.every((id) => existing.includes(id));
    if (!same) {
      throw new AppError(400, 'BAD_REQUEST', 'L’ordine deve contenere tutti i calendari.');
    }
    const update = this.sqlite.prepare('UPDATE calendars SET sort_order = ? WHERE id = ?');
    this.sqlite.transaction(() => {
      ids.forEach((id, index) => update.run(index, id));
    })();
    return this.list();
  }

  /**
   * Deletes a calendar. Its events (trash included) must be moved to `moveTo` first: events are
   * never deleted as a side effect. The last calendar cannot be deleted.
   */
  delete(id: number, moveTo?: number): void {
    this.get(id);
    if (this.list().length === 1) {
      throw new AppError(409, 'CONFLICT', 'Serve almeno un calendario.');
    }
    const used = this.sqlite
      .prepare('SELECT count(*) AS n FROM events WHERE calendar_id = ?')
      .get(id) as { n: number };
    this.sqlite.transaction(() => {
      if (used.n > 0) {
        if (moveTo === undefined) {
          throw new AppError(
            409,
            'CONFLICT',
            `Il calendario contiene ${String(used.n)} eventi: scegli dove spostarli prima di eliminarlo.`,
          );
        }
        if (moveTo === id) {
          throw new AppError(400, 'BAD_REQUEST', 'Scegli un calendario diverso.');
        }
        this.get(moveTo);
        this.sqlite
          .prepare(
            'UPDATE events SET calendar_id = ?, sequence = sequence + 1, updated_at = ? WHERE calendar_id = ?',
          )
          .run(moveTo, this.now(), id);
      }
      this.sqlite.prepare('DELETE FROM calendars WHERE id = ?').run(id);
      // Feeds that listed this calendar stop including it (an empty list publishes no events:
      // it must never turn into NULL, which means "all calendars").
      const feeds = this.sqlite
        .prepare('SELECT id, calendar_ids FROM ics_feeds WHERE calendar_ids IS NOT NULL')
        .all() as { id: number; calendar_ids: string }[];
      for (const feed of feeds) {
        const ids = (JSON.parse(feed.calendar_ids) as number[]).filter((value) => value !== id);
        this.sqlite
          .prepare('UPDATE ics_feeds SET calendar_ids = ? WHERE id = ?')
          .run(JSON.stringify(ids), feed.id);
      }
    })();
  }
}
