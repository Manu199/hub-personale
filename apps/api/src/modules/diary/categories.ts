import type { Category, CategoryIcon, CategoryInput } from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { AppError } from '../../lib/errors';

interface CategoryRow {
  id: number;
  name: string;
  color: string;
  icon: string;
  sort_order: number;
  template: string;
  srs_enabled: number;
  entry_count: number;
}

function toCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    icon: row.icon as CategoryIcon,
    sortOrder: row.sort_order,
    template: row.template,
    srsEnabled: row.srs_enabled === 1,
    entryCount: row.entry_count,
  };
}

const NAME_TAKEN = 'Esiste già una categoria con questo nome.';

export class CategoryService {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly now: () => number,
  ) {}

  private get sqlite() {
    return this.database.sqlite;
  }

  /** All categories in the user's order, with how many entries (outside the trash) each has. */
  list(): Category[] {
    const rows = this.sqlite
      .prepare(
        `SELECT c.*, (SELECT count(*) FROM entries e WHERE e.category_id = c.id AND e.deleted_at IS NULL) AS entry_count
         FROM categories c ORDER BY c.sort_order, c.id`,
      )
      .all() as CategoryRow[];
    return rows.map(toCategory);
  }

  get(id: number): Category {
    const category = this.list().find((item) => item.id === id);
    if (!category) throw new AppError(404, 'NOT_FOUND', 'Categoria non trovata.');
    return category;
  }

  findByName(name: string): Category | undefined {
    return this.list().find((item) => item.name.toLowerCase() === name.trim().toLowerCase());
  }

  create(input: CategoryInput): Category {
    if (this.findByName(input.name)) throw new AppError(409, 'CONFLICT', NAME_TAKEN);
    const now = this.now();
    const next = this.sqlite
      .prepare('SELECT coalesce(max(sort_order) + 1, 0) AS n FROM categories')
      .get() as { n: number };
    const result = this.sqlite
      .prepare(
        `INSERT INTO categories (name, color, icon, sort_order, template, srs_enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.name,
        input.color,
        input.icon,
        next.n,
        input.template,
        input.srsEnabled ? 1 : 0,
        now,
        now,
      );
    return this.get(Number(result.lastInsertRowid));
  }

  update(id: number, input: CategoryInput): Category {
    this.get(id);
    const clash = this.findByName(input.name);
    if (clash && clash.id !== id) throw new AppError(409, 'CONFLICT', NAME_TAKEN);
    this.sqlite
      .prepare(
        `UPDATE categories SET name = ?, color = ?, icon = ?, template = ?, srs_enabled = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        input.name,
        input.color,
        input.icon,
        input.template,
        input.srsEnabled ? 1 : 0,
        this.now(),
        id,
      );
    return this.get(id);
  }

  /** New order: `ids` must list every category exactly once. */
  reorder(ids: number[]): Category[] {
    const existing = this.list().map((category) => category.id);
    const same =
      ids.length === existing.length &&
      new Set(ids).size === ids.length &&
      ids.every((id) => existing.includes(id));
    if (!same) {
      throw new AppError(400, 'BAD_REQUEST', 'L’ordine deve contenere tutte le categorie.');
    }
    const update = this.sqlite.prepare('UPDATE categories SET sort_order = ? WHERE id = ?');
    this.sqlite.transaction(() => {
      ids.forEach((id, index) => update.run(index, id));
    })();
    return this.list();
  }

  /**
   * Deletes a category. If entries use it (trash included), they must be moved to `moveTo` first:
   * entries are never deleted as a side effect of deleting a category.
   */
  delete(id: number, moveTo?: number): void {
    this.get(id);
    const used = this.sqlite
      .prepare('SELECT count(*) AS n FROM entries WHERE category_id = ?')
      .get(id) as { n: number };
    if (used.n > 0) {
      if (moveTo === undefined) {
        throw new AppError(
          409,
          'CONFLICT',
          `La categoria contiene ${String(used.n)} voci: scegli dove spostarle prima di eliminarla.`,
        );
      }
      if (moveTo === id) {
        throw new AppError(
          400,
          'BAD_REQUEST',
          'Scegli una categoria diversa da quella da eliminare.',
        );
      }
      this.get(moveTo);
    }
    if (this.list().length === 1) {
      throw new AppError(409, 'CONFLICT', 'Serve almeno una categoria.');
    }
    this.sqlite.transaction(() => {
      if (moveTo !== undefined) {
        this.sqlite
          .prepare('UPDATE entries SET category_id = ? WHERE category_id = ?')
          .run(moveTo, id);
      }
      this.sqlite.prepare('DELETE FROM categories WHERE id = ?').run(id);
    })();
  }
}
