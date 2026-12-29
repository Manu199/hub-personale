import type { z } from 'zod';
import {
  APP_TIMEZONE,
  manualOrder,
  type Subtask,
  type Task,
  type TaskOccurrence,
  type taskInputSchema,
  type taskListQuerySchema,
  type taskUpdateSchema,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import type { ChangeBus } from '../../lib/change-bus';
import { AppError } from '../../lib/errors';
import { uuidv7 } from '../../lib/ids';
import { localDateIn, startOfDayMs } from '../calendar/recurrence';

const DAY_MS = 86_400_000;

export const TASK_TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

type TaskInputData = z.output<typeof taskInputSchema>;
type TaskUpdateData = z.output<typeof taskUpdateSchema>;
type TaskListQuery = z.output<typeof taskListQuerySchema>;

export interface TaskRow {
  id: number;
  uid: string;
  parent_id: number | null;
  parent_uid?: string | null;
  title: string;
  notes: string;
  due_date: string | null;
  due_at: number | null;
  priority: number;
  project: string | null;
  completed_at: number | null;
  sort_order: number;
  position: number | null;
  reminders: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

const SELECT_TASK = `SELECT t.*, p.uid AS parent_uid FROM tasks t LEFT JOIN tasks p ON p.id = t.parent_id`;
const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

function toSubtask(row: TaskRow): Subtask {
  return {
    uid: row.uid,
    parentUid: row.parent_uid ?? null,
    title: row.title,
    notes: row.notes,
    dueDate: row.due_date,
    dueAt: iso(row.due_at),
    priority: row.priority,
    project: row.project,
    position: row.position,
    reminders: JSON.parse(row.reminders) as number[],
    completedAt: iso(row.completed_at),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    deletedAt: iso(row.deleted_at),
  };
}

/**
 * Sorting of open to-do: overdue and soonest first, undated last; then higher priority, then
 * creation order. Dated items compare by the instant they are due (a date counts as its start).
 */
function dueKey(row: TaskRow): number {
  if (row.due_at !== null) return row.due_at;
  if (row.due_date !== null) return startOfDayMs(row.due_date, APP_TIMEZONE);
  return Number.MAX_SAFE_INTEGER;
}

function compareTasks(a: TaskRow, b: TaskRow): number {
  return (
    dueKey(a) - dueKey(b) || b.priority - a.priority || a.sort_order - b.sort_order || a.id - b.id
  );
}

/** To-do with optional due date/time, priority, project and one level of subtasks. */
export class TaskService {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly bus: ChangeBus,
    private readonly now: () => number,
  ) {}

  private get sqlite() {
    return this.database.sqlite;
  }

  findRow(uid: string): TaskRow | undefined {
    return this.sqlite.prepare(`${SELECT_TASK} WHERE t.uid = ?`).get(uid) as TaskRow | undefined;
  }

  private requireRow(uid: string, { includeTrash = false } = {}): TaskRow {
    const row = this.findRow(uid);
    if (!row || (row.deleted_at !== null && !includeTrash)) {
      throw new AppError(404, 'NOT_FOUND', 'Attività non trovata.');
    }
    return row;
  }

  private withSubtasks(row: TaskRow, { includeTrash = false } = {}): Task {
    const children = this.sqlite
      .prepare(
        `${SELECT_TASK} WHERE t.parent_id = ? ${includeTrash ? '' : 'AND t.deleted_at IS NULL'} ORDER BY t.sort_order, t.id`,
      )
      .all(row.id) as TaskRow[];
    return { ...toSubtask(row), subtasks: children.map(toSubtask) };
  }

  get(uid: string): Task {
    const row = this.requireRow(uid);
    // A subtask is shown inside its parent.
    return this.withSubtasks(row);
  }

  /**
   * Top-level to-do. "open": not completed (completed subtasks are still listed under them);
   * "done": completed, most recent first.
   */
  list(query: TaskListQuery): Task[] {
    const done = query.status === 'done';
    const rows = this.sqlite
      .prepare(
        `${SELECT_TASK} WHERE t.parent_id IS NULL AND t.deleted_at IS NULL
           AND t.completed_at IS ${done ? 'NOT NULL' : 'NULL'}
           ${query.project === undefined ? '' : 'AND t.project = @project COLLATE NOCASE'}
         ${done ? 'ORDER BY t.completed_at DESC LIMIT 500' : ''}`,
      )
      .all(query.project === undefined ? {} : { project: query.project }) as TaskRow[];
    const sorted = done ? rows : manualOrder([...rows].sort(compareTasks));
    return sorted.map((row) => this.withSubtasks(row));
  }

  projects(): { name: string; open: number }[] {
    return this.sqlite
      .prepare(
        `SELECT project AS name, sum(CASE WHEN completed_at IS NULL THEN 1 ELSE 0 END) AS open
         FROM tasks WHERE project IS NOT NULL AND deleted_at IS NULL
         GROUP BY project COLLATE NOCASE ORDER BY project COLLATE NOCASE`,
      )
      .all() as { name: string; open: number }[];
  }

  create(input: TaskInputData): Task {
    let parentId: number | null = null;
    if (input.parentUid !== null) {
      const parent = this.requireRow(input.parentUid);
      if (parent.parent_id !== null) {
        throw new AppError(400, 'BAD_REQUEST', 'Una sottoattività non può averne altre.');
      }
      parentId = parent.id;
    }
    const now = this.now();
    const uid = uuidv7(now);
    const next = this.sqlite
      .prepare('SELECT coalesce(max(sort_order) + 1, 0) AS n FROM tasks WHERE parent_id IS ?')
      .get(parentId) as { n: number };
    this.sqlite
      .prepare(
        `INSERT INTO tasks (uid, parent_id, title, notes, due_date, due_at, priority, project, sort_order, reminders,
           created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        uid,
        parentId,
        input.title,
        input.notes,
        input.dueDate,
        input.dueAt === null ? null : Date.parse(input.dueAt),
        input.priority,
        input.project,
        next.n,
        JSON.stringify(input.reminders),
        now,
        now,
      );
    this.bus.emit({ type: 'task', uid });
    return parentId === null ? this.get(uid) : this.get(input.parentUid ?? uid);
  }

  update(uid: string, input: TaskUpdateData): Task {
    const row = this.requireRow(uid);
    const now = this.now();
    const completedAt = input.completed ? (row.completed_at ?? now) : null;
    const dueAt = input.dueAt === null ? null : Date.parse(input.dueAt);
    // Moved to another day: its place among the tasks of the old one means nothing there.
    const sameDue = row.due_date === input.dueDate && row.due_at === dueAt;
    this.sqlite
      .prepare(
        `UPDATE tasks SET title = ?, notes = ?, due_date = ?, due_at = ?, priority = ?, project = ?, reminders = ?,
           completed_at = ?, position = ?, updated_at = ? WHERE id = ?`,
      )
      .run(
        input.title,
        input.notes,
        input.dueDate,
        dueAt,
        input.priority,
        input.project,
        JSON.stringify(input.reminders),
        completedAt,
        sameDue ? row.position : null,
        now,
        row.id,
      );
    this.bus.emit({ type: 'task', uid });
    return this.topLevel(row);
  }

  /**
   * Saves the order chosen by dragging: a group of the list, or the subtasks of a task. Unknown
   * ids are skipped (a task may have been deleted meanwhile on another device).
   */
  reorder(uids: readonly string[]): void {
    const update = this.sqlite.prepare(
      `UPDATE tasks SET position = CASE WHEN parent_id IS NULL THEN @index ELSE position END,
         sort_order = CASE WHEN parent_id IS NULL THEN sort_order ELSE @index END
       WHERE uid = @uid`,
    );
    this.sqlite.transaction(() => {
      uids.forEach((uid, index) => update.run({ uid, index }));
    })();
  }

  setCompleted(uid: string, completed: boolean): Task {
    const row = this.requireRow(uid);
    const now = this.now();
    this.sqlite
      .prepare('UPDATE tasks SET completed_at = ?, updated_at = ? WHERE id = ?')
      .run(completed ? (row.completed_at ?? now) : null, now, row.id);
    this.bus.emit({ type: 'task', uid });
    return this.topLevel(row);
  }

  /** The task as shown in lists: a subtask is returned inside its parent. */
  private topLevel(row: TaskRow): Task {
    return this.get(row.parent_uid ?? row.uid);
  }

  /** Moves a task (and its subtasks) to the trash. */
  delete(uid: string): void {
    const row = this.requireRow(uid);
    const now = this.now();
    const children = this.sqlite
      .prepare('SELECT uid FROM tasks WHERE parent_id = ? AND deleted_at IS NULL')
      .all(row.id) as { uid: string }[];
    this.sqlite.transaction(() => {
      this.sqlite
        .prepare('UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ?')
        .run(now, now, row.id);
      // Subtasks go with their parent, and come back with it.
      this.sqlite
        .prepare(
          'UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE parent_id = ? AND deleted_at IS NULL',
        )
        .run(now, now, row.id);
    })();
    for (const item of [row, ...children]) this.bus.emit({ type: 'task', uid: item.uid });
  }

  /** Top-level tasks in the trash, plus subtasks whose parent is not there. */
  trash(): Task[] {
    const rows = this.sqlite
      .prepare(
        `${SELECT_TASK} WHERE t.deleted_at IS NOT NULL AND (t.parent_id IS NULL OR p.deleted_at IS NULL)
         ORDER BY t.deleted_at DESC`,
      )
      .all() as TaskRow[];
    return rows.map((row) => this.withSubtasks(row, { includeTrash: true }));
  }

  restore(uid: string): void {
    const row = this.requireRow(uid, { includeTrash: true });
    if (row.deleted_at === null) return;
    const parent =
      row.parent_id === null
        ? undefined
        : (this.sqlite.prepare('SELECT deleted_at FROM tasks WHERE id = ?').get(row.parent_id) as
            { deleted_at: number | null } | undefined);
    if (parent && parent.deleted_at !== null) {
      throw new AppError(409, 'CONFLICT', 'Ripristina prima l’attività principale.');
    }
    const now = this.now();
    this.sqlite.transaction(() => {
      this.sqlite
        .prepare('UPDATE tasks SET deleted_at = NULL, updated_at = ? WHERE id = ?')
        .run(now, row.id);
      // Subtasks trashed together with the parent come back too.
      this.sqlite
        .prepare(
          'UPDATE tasks SET deleted_at = NULL, updated_at = ? WHERE parent_id = ? AND deleted_at = ?',
        )
        .run(now, row.id, row.deleted_at);
    })();
    this.bus.emit({ type: 'task', uid });
  }

  purge(uid: string): void {
    const row = this.requireRow(uid, { includeTrash: true });
    if (row.deleted_at === null)
      throw new AppError(409, 'CONFLICT', 'Sposta prima l’attività nel cestino.');
    this.sqlite.prepare('DELETE FROM tasks WHERE id = ?').run(row.id);
    this.bus.emit({ type: 'task', uid });
  }

  emptyTrash(): number {
    return this.sqlite.prepare('DELETE FROM tasks WHERE deleted_at IS NOT NULL').run().changes;
  }

  purgeExpiredTrash(): number {
    return this.sqlite
      .prepare('DELETE FROM tasks WHERE deleted_at IS NOT NULL AND deleted_at < ?')
      .run(this.now() - TASK_TRASH_RETENTION_MS).changes;
  }

  /** Tasks (and subtasks) not in the trash whose due day/instant falls in [start, end) ms. */
  dueBetween(start: number, end: number, { includeCompleted = true } = {}): TaskRow[] {
    const rows = this.sqlite
      .prepare(
        `${SELECT_TASK} WHERE t.deleted_at IS NULL AND (p.id IS NULL OR p.deleted_at IS NULL)
           AND ((t.due_at >= @start AND t.due_at < @end) OR (t.due_date >= @fromDate AND t.due_date <= @toDate))
           ${includeCompleted ? '' : 'AND t.completed_at IS NULL'}`,
      )
      // Dates are compared loosely in SQL (a day either side) and exactly below.
      .all({
        start,
        end,
        fromDate: localDateIn(start - DAY_MS, APP_TIMEZONE),
        toDate: localDateIn(end + DAY_MS, APP_TIMEZONE),
      }) as TaskRow[];
    return rows
      .filter((row) => {
        const due = dueKey(row);
        return due >= start && due < end;
      })
      .sort(compareTasks);
  }

  /** How many tasks (not subtasks) were completed since `start` (ms). */
  completedSince(start: number): number {
    const row = this.sqlite
      .prepare(
        `SELECT COUNT(*) AS n FROM tasks
         WHERE completed_at >= ? AND parent_id IS NULL AND deleted_at IS NULL`,
      )
      .get(start) as { n: number };
    return row.n;
  }

  /** Tasks with a due date, as calendar items (local dates, `to` exclusive). */
  occurrences(from: string, to: string): TaskOccurrence[] {
    return this.dueBetween(startOfDayMs(from, APP_TIMEZONE), startOfDayMs(to, APP_TIMEZONE)).map(
      toTaskOccurrence,
    );
  }
}

export function toTaskOccurrence(row: TaskRow): TaskOccurrence {
  return {
    key: `task|${row.uid}`,
    uid: row.uid,
    parentUid: row.parent_uid ?? null,
    title: row.title,
    allDay: row.due_at === null,
    start: row.due_at === null ? (row.due_date ?? '') : new Date(row.due_at).toISOString(),
    priority: row.priority,
    project: row.project,
    completed: row.completed_at !== null,
  };
}
