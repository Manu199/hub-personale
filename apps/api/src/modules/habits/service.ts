import {
  addDays,
  HABIT_HISTORY_DAYS,
  type Habit,
  type HabitHistory,
  type habitInputSchema,
  type habitUpdateSchema,
} from '@qg/shared';
import type { z } from 'zod';
import type { DatabaseHandle } from '../../db/client';
import { AppError } from '../../lib/errors';
import { localDateOf } from '../../lib/time';
import {
  ALL_WEEKDAYS_MASK,
  computeHabit,
  habitDay,
  maskToWeekdays,
  weekdaysToMask,
  type HabitRule,
} from './stats';

type HabitInputData = z.output<typeof habitInputSchema>;
type HabitUpdateData = z.output<typeof habitUpdateSchema>;

interface HabitRow {
  id: number;
  name: string;
  icon: string;
  color: string;
  frequency: 'daily' | 'weekly';
  target: number;
  weekdays: number;
  sort_order: number;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
}

/** Daily and weekly habits with their check-ins; statistics are computed on read. */
export class HabitService {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly now: () => number,
  ) {}

  private get sqlite() {
    return this.database.sqlite;
  }

  today(): string {
    return localDateOf(this.now());
  }

  private row(id: number): HabitRow {
    const row = this.sqlite.prepare('SELECT * FROM habits WHERE id = ?').get(id) as
      HabitRow | undefined;
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Abitudine non trovata.');
    return row;
  }

  /** Check-ins of the habits from `from` on. */
  private logsOf(ids: readonly number[], from: string): Map<number, Map<string, number>> {
    const result = new Map<number, Map<string, number>>(ids.map((id) => [id, new Map()]));
    if (ids.length === 0) return result;
    const rows = this.sqlite
      .prepare(
        `SELECT habit_id, date, count FROM habit_logs
         WHERE date >= ? AND habit_id IN (${ids.map(() => '?').join(',')})`,
      )
      .all(from, ...ids) as { habit_id: number; date: string; count: number }[];
    for (const row of rows) result.get(row.habit_id)?.set(row.date, row.count);
    return result;
  }

  private rule(row: HabitRow, logs: ReadonlyMap<string, number>): HabitRule {
    let since = localDateOf(row.created_at);
    for (const date of logs.keys()) if (date < since) since = date;
    return {
      frequency: row.frequency,
      target: row.target,
      weekdays: row.frequency === 'weekly' ? ALL_WEEKDAYS_MASK : row.weekdays,
      since,
    };
  }

  private toHabit(row: HabitRow, logs: ReadonlyMap<string, number>, today: string): Habit {
    const computed = computeHabit(this.rule(row, logs), logs, today);
    return {
      id: row.id,
      name: row.name,
      icon: row.icon,
      color: row.color,
      frequency: row.frequency,
      target: row.target,
      weekdays: maskToWeekdays(row.weekdays),
      sortOrder: row.sort_order,
      archived: row.archived_at !== null,
      createdAt: new Date(row.created_at).toISOString(),
      ...computed,
    };
  }

  list(archived = false): Habit[] {
    const rows = this.sqlite
      .prepare(`SELECT * FROM habits WHERE (archived_at IS NOT NULL) = ? ORDER BY sort_order, id`)
      .all(archived ? 1 : 0) as HabitRow[];
    const today = this.today();
    // Streaks look back over the whole history; it is small (one row per habit per day).
    const logs = this.logsOf(
      rows.map((row) => row.id),
      '0000-00-00',
    );
    return rows.map((row) => this.toHabit(row, logs.get(row.id) ?? new Map(), today));
  }

  get(id: number): Habit {
    const row = this.row(id);
    return this.toHabit(row, this.logsOf([id], '0000-00-00').get(id) ?? new Map(), this.today());
  }

  /** Active habits due today, for the Home. */
  dueToday(): Habit[] {
    return this.list(false).filter((habit) => habit.today.due);
  }

  create(input: HabitInputData): Habit {
    const now = this.now();
    const order = (
      this.sqlite.prepare('SELECT coalesce(max(sort_order) + 1, 0) AS n FROM habits').get() as {
        n: number;
      }
    ).n;
    const result = this.sqlite
      .prepare(
        `INSERT INTO habits (name, icon, color, frequency, target, weekdays, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.name,
        input.icon,
        input.color,
        input.frequency,
        input.target,
        input.frequency === 'weekly' ? ALL_WEEKDAYS_MASK : weekdaysToMask(input.weekdays),
        order,
        now,
        now,
      );
    return this.get(Number(result.lastInsertRowid));
  }

  update(id: number, input: HabitUpdateData): Habit {
    const row = this.row(id);
    const now = this.now();
    this.sqlite
      .prepare(
        `UPDATE habits SET name = ?, icon = ?, color = ?, frequency = ?, target = ?, weekdays = ?,
           archived_at = ?, updated_at = ? WHERE id = ?`,
      )
      .run(
        input.name,
        input.icon,
        input.color,
        input.frequency,
        input.target,
        input.frequency === 'weekly' ? ALL_WEEKDAYS_MASK : weekdaysToMask(input.weekdays),
        input.archived ? (row.archived_at ?? now) : null,
        now,
        id,
      );
    return this.get(id);
  }

  /** Deletes the habit and its whole history (archiving keeps it). */
  delete(id: number): void {
    this.row(id);
    this.sqlite.prepare('DELETE FROM habits WHERE id = ?').run(id);
  }

  reorder(ids: number[]): Habit[] {
    const update = this.sqlite.prepare('UPDATE habits SET sort_order = ? WHERE id = ?');
    this.sqlite.transaction(() => {
      ids.forEach((id, index) => update.run(index, id));
    })();
    return this.list(false);
  }

  /** Sets the count of a day (0 removes the check-in). Future days cannot be ticked. */
  setCount(id: number, date: string, count: number): Habit {
    this.row(id);
    const today = this.today();
    if (date > today) {
      throw new AppError(400, 'BAD_REQUEST', 'Non puoi segnare un giorno futuro.');
    }
    if (date < addDays(today, 1 - HABIT_HISTORY_DAYS)) {
      throw new AppError(400, 'BAD_REQUEST', 'Puoi modificare solo l’ultimo anno.');
    }
    if (count === 0) {
      this.sqlite.prepare('DELETE FROM habit_logs WHERE habit_id = ? AND date = ?').run(id, date);
    } else {
      this.sqlite
        .prepare(
          `INSERT INTO habit_logs (habit_id, date, count) VALUES (?, ?, ?)
           ON CONFLICT (habit_id, date) DO UPDATE SET count = excluded.count`,
        )
        .run(id, date, count);
    }
    return this.get(id);
  }

  /** The last year, day by day, for the heatmap. */
  history(id: number): HabitHistory {
    const row = this.row(id);
    const to = this.today();
    const from = addDays(to, 1 - HABIT_HISTORY_DAYS);
    const allLogs = this.logsOf([id], '0000-00-00').get(id) ?? new Map<string, number>();
    const rule = this.rule(row, allLogs);
    const days = [];
    for (let date = from; date <= to; date = addDays(date, 1)) {
      days.push(habitDay(rule, allLogs, date));
    }
    return { from, to, days };
  }
}
