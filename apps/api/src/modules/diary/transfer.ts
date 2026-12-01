import { strFromU8, strToU8, unzipSync, zipSync, type Unzipped } from 'fflate';
import { z } from 'zod';
import { CATEGORY_ICONS, entryFilterSchema, normalizeTag, type ImportReport } from '@qg/shared';
import { unseal } from '../../lib/crypto';
import { AppError } from '../../lib/errors';
import { UUID_PATTERN, uuidv7 } from '../../lib/ids';
import { fileStampInRome, fromRomeWallTime, isoInRome, localDateOf } from '../../lib/time';
import type { CategoryService } from './categories';
import { entrySealContext, type EntryRow, type EntryService, type EntryWrite } from './entries';
import {
  EntryFileError,
  parseEntryFile,
  safeFileName,
  serializeEntryFile,
  type EntryFrontmatter,
} from './markdown-file';
import type { VaultService } from './vault';

/**
 * ZIP export/import of the diary, compatible with Obsidian:
 *
 *   Diario/<Categoria>/<anno>/<2026-12-01 2105> <Titolo>.md   one file per entry
 *   _qg/manifest.json        format version
 *   _qg/categories.json      colours, icons, order, templates
 *   _qg/saved-filters.json   saved searches (by category name)
 *   _qg/vault.json           sealed key material, when encrypted private entries are included
 *
 * Exporting and re-importing restores the diary exactly (ids, dates, tags, flags, categories).
 */

export const ENCRYPTED_FORMAT = 'qg-v1';
const MAX_IMPORT_FILES = 20_000;
const MAX_UNCOMPRESSED_BYTES = 200 * 1024 * 1024;

const categoriesFileSchema = z.array(
  z.object({
    name: z.string().min(1).max(40),
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
    icon: z.enum(CATEGORY_ICONS),
    template: z.string().max(10_000),
    srsEnabled: z.boolean(),
  }),
);
const savedFiltersFileSchema = z.array(
  z.object({
    name: z.string().min(1).max(60),
    filter: entryFilterSchema.omit({ categoryId: true }),
    categoryName: z.string().nullable(),
  }),
);
const vaultFileSchema = z.object({
  kdfSalt: z.string(),
  kdfParams: z.unknown(),
  dekByPassphrase: z.string(),
  dekByRecoveryKey: z.string(),
});

export type PrivateExportMode = 'encrypted' | 'plain' | 'skip';

export class DiaryTransfer {
  constructor(
    private readonly entries: EntryService,
    private readonly categories: CategoryService,
    private readonly vault: VaultService,
    private readonly now: () => number,
  ) {}

  // --- Export -------------------------------------------------------------------------------

  export(mode: PrivateExportMode, sessionId: string): { zip: Uint8Array; filename: string } {
    const rows = this.entries.allRows();
    const hasPrivate = rows.some((row) => row.is_private === 1);
    const dek = mode === 'plain' && hasPrivate ? this.vault.requireKey(sessionId) : null;
    const categoryNames = new Map(this.categories.list().map((c) => [c.id, c.name]));

    const files: Record<string, Uint8Array> = {};
    const usedPaths = new Set<string>();
    let exportedEncrypted = false;

    for (const row of rows) {
      if (row.is_private === 1 && mode === 'skip') continue;
      const encrypted = row.is_private === 1 && mode === 'encrypted';
      const content = encrypted ? null : this.entries.readContent(row, dek);
      if (!encrypted && !content) continue; // unreachable: plain mode required the key
      exportedEncrypted ||= encrypted;

      const category = categoryNames.get(row.category_id) ?? 'Senza categoria';
      const title = content?.title ?? null;
      const manualTags = row.manual_tags ? row.manual_tags.split('\u001f') : [];
      const frontmatter: EntryFrontmatter = {
        id: row.uid,
        ...(content && title !== null ? { title } : {}),
        date: isoInRome(row.occurred_at),
        category,
        ...(manualTags.length > 0 ? { tags: manualTags } : {}),
        important: row.is_important === 1,
        pinned: row.is_pinned === 1,
        review: row.needs_review === 1,
        private: row.is_private === 1,
        ...(encrypted ? { encrypted: ENCRYPTED_FORMAT } : {}),
        created: isoInRome(row.created_at),
        updated: isoInRome(row.updated_at),
      };
      const body = encrypted ? (row.enc_payload ?? '') : (content?.body ?? '');
      const year = localDateOf(row.occurred_at).slice(0, 4);
      const name = encrypted ? 'Voce privata' : safeFileName(title ?? '', 'Senza titolo');
      const base = `Diario/${safeFileName(category)}/${year}/${fileStampInRome(row.occurred_at)} ${name}`;
      let path = `${base}.md`;
      for (let n = 2; usedPaths.has(path.toLowerCase()); n += 1) path = `${base} (${String(n)}).md`;
      usedPaths.add(path.toLowerCase());
      files[path] = strToU8(serializeEntryFile(frontmatter, body));
    }

    const categories = this.categories.list();
    files['_qg/manifest.json'] = json({
      format: 'qg-diary',
      version: 1,
      exportedAt: new Date(this.now()).toISOString(),
    });
    files['_qg/categories.json'] = json(
      categories.map(({ name, color, icon, template, srsEnabled }) => ({
        name,
        color,
        icon,
        template,
        srsEnabled,
      })),
    );
    files['_qg/saved-filters.json'] = json(
      this.entries.savedFilters().map(({ name, filter }) => {
        const { categoryId, ...rest } = filter;
        return {
          name,
          filter: rest,
          categoryName: categoryId === undefined ? null : (categoryNames.get(categoryId) ?? null),
        };
      }),
    );
    if (exportedEncrypted) {
      const material = this.vault.exportMaterial();
      if (material) files['_qg/vault.json'] = json(material);
    }

    return {
      zip: zipSync(files, { level: 6 }),
      filename: `qg-diario-${localDateOf(this.now())}.zip`,
    };
  }

  // --- Import -------------------------------------------------------------------------------

  import(zip: Uint8Array, sessionId: string): ImportReport {
    const files = readZip(zip);
    const report: ImportReport = {
      created: 0,
      updated: 0,
      unchanged: 0,
      categoriesCreated: 0,
      errors: [],
    };
    const fail = (file: string, message: string) => report.errors.push({ file, message });

    // Categories first, so entries can find them by name.
    const categoriesFile = files['_qg/categories.json'];
    if (categoriesFile) {
      const parsed = categoriesFileSchema.safeParse(parseJson(categoriesFile));
      if (!parsed.success) fail('_qg/categories.json', 'Elenco delle categorie non valido.');
      else {
        for (const category of parsed.data) {
          if (!this.categories.findByName(category.name)) {
            this.categories.create(category);
            report.categoriesCreated += 1;
          }
        }
      }
    }

    // Encrypted private entries are only readable with the vault they were sealed with.
    let vaultMatches = true;
    const vaultFile = files['_qg/vault.json'];
    if (vaultFile) {
      const parsed = vaultFileSchema.safeParse(parseJson(vaultFile));
      if (!parsed.success) {
        fail('_qg/vault.json', 'Dati della cassaforte non validi.');
        vaultMatches = false;
      } else if (!this.vault.importMaterial(parsed.data)) {
        // This instance already has a vault: same data key only if it is the same vault.
        vaultMatches = sameVault(this.vault.exportMaterial(), parsed.data);
      }
    }

    for (const [path, data] of Object.entries(files)) {
      if (path.startsWith('_qg/') || !path.toLowerCase().endsWith('.md')) continue;
      try {
        const outcome = this.importFile(path, strFromU8(data), sessionId, vaultMatches, report);
        report[outcome] += 1;
      } catch (error) {
        fail(
          path,
          error instanceof AppError || error instanceof EntryFileError
            ? error.message
            : 'Errore imprevisto durante l’importazione.',
        );
      }
    }

    const filtersFile = files['_qg/saved-filters.json'];
    if (filtersFile) {
      const parsed = savedFiltersFileSchema.safeParse(parseJson(filtersFile));
      if (!parsed.success) fail('_qg/saved-filters.json', 'Filtri salvati non validi.');
      else {
        const existing = new Set(this.entries.savedFilters().map((f) => f.name.toLowerCase()));
        for (const { name, filter, categoryName } of parsed.data) {
          if (existing.has(name.toLowerCase())) continue;
          const categoryId = categoryName
            ? this.categories.findByName(categoryName)?.id
            : undefined;
          this.entries.saveFilter(name, {
            ...filter,
            ...(categoryId === undefined ? {} : { categoryId }),
          });
        }
      }
    }
    return report;
  }

  private importFile(
    path: string,
    text: string,
    sessionId: string,
    vaultMatches: boolean,
    report: ImportReport,
  ): 'created' | 'updated' | 'unchanged' {
    const { frontmatter: fm, body } = parseEntryFile(text);
    const now = this.now();
    const segments = path.split('/');
    const fileName = (segments.at(-1) ?? '').replace(/\.md$/i, '');
    const stamp = /^(\d{4}-\d{2}-\d{2}) (\d{2})(\d{2})\s*(.*)$/.exec(fileName);

    const uid = fm?.id && UUID_PATTERN.test(fm.id) ? fm.id : uuidv7(now);
    const occurredAt =
      parseDate(fm?.date) ??
      (stamp?.[1] ? fromRomeWallTime(stamp[1], Number(stamp[2]), Number(stamp[3])) : now);

    // Category: frontmatter, then the folder (Diario/<Categoria>/…), then "Note generali".
    const folderCategory =
      segments[0] === 'Diario' && segments.length > 2 ? segments[1] : undefined;
    const categoryName = fm?.category ?? folderCategory;
    let category = categoryName ? this.categories.findByName(categoryName) : undefined;
    if (!category && fm?.category) {
      category = this.categories.create({
        name: fm.category.slice(0, 40),
        color: '#64748b',
        icon: 'folder',
        template: '',
        srsEnabled: false,
      });
      report.categoriesCreated += 1;
    }
    category ??= this.categories.findByName('Note generali') ?? this.categories.list()[0];
    if (!category) throw new AppError(409, 'CONFLICT', 'Nessuna categoria disponibile.');

    // A plain Obsidian note has no frontmatter title: its file name is the title.
    const title =
      fm?.hasTitle === true
        ? (fm.title ?? null)
        : fm?.id
          ? null
          : (stamp ? (stamp[4] ?? '') : fileName).trim() || null;

    const isPrivate = fm?.private === true;
    const encrypted = isPrivate && fm.encrypted === ENCRYPTED_FORMAT;
    let sealedPayload: string | undefined;
    let dek: Buffer | undefined;
    if (encrypted) {
      if (!vaultMatches) {
        throw new AppError(
          409,
          'CONFLICT',
          'Voce privata cifrata con un’altra passphrase: esportala in chiaro dall’istanza di origine.',
        );
      }
      sealedPayload = body.trim();
      const key = this.vault.key(sessionId);
      if (key) unseal(sealedPayload, key, entrySealContext(uid)); // throws if it does not belong here
    } else if (isPrivate) {
      dek = this.vault.key(sessionId) ?? undefined;
      if (!dek) {
        throw new AppError(
          423,
          'VAULT_LOCKED',
          'Per importare voci private in chiaro sblocca prima le voci private.',
        );
      }
    }

    const manualTags = [
      ...new Set((fm?.tags ?? []).map((tag) => normalizeTag(tag)).filter((tag) => tag !== null)),
    ];
    const data: EntryWrite = {
      uid,
      title: encrypted ? null : title,
      body: encrypted ? '' : body,
      occurredAt,
      categoryId: category.id,
      important: fm?.important === true,
      pinned: fm?.pinned === true,
      review: fm?.review === true,
      isPrivate,
      manualTags,
      createdAt: parseDate(fm?.created) ?? now,
      updatedAt: parseDate(fm?.updated) ?? now,
      ...(sealedPayload ? { sealedPayload } : {}),
      ...(dek ? { dek } : {}),
    };

    const existing = this.entries.findRow(uid);
    if (!existing) {
      this.entries.write(null, data);
      return 'created';
    }
    if (existing.deleted_at === null && this.isSame(existing, data, sessionId)) return 'unchanged';
    this.entries.write(existing.id, data);
    this.entries.undelete(existing.id);
    return 'updated';
  }

  private isSame(row: EntryRow, data: EntryWrite, sessionId: string): boolean {
    const sameMeta =
      row.occurred_at === data.occurredAt &&
      row.category_id === data.categoryId &&
      (row.is_important === 1) === data.important &&
      (row.is_pinned === 1) === data.pinned &&
      (row.needs_review === 1) === data.review &&
      (row.is_private === 1) === data.isPrivate &&
      (row.manual_tags ?? '') === [...data.manualTags].sort().join('\u001f');
    if (!sameMeta) return false;
    if (data.sealedPayload) return row.enc_payload === data.sealedPayload;
    const content = this.entries.readContent(row, this.vault.key(sessionId));
    if (!content) return false;
    const title = data.title?.trim() ? data.title.trim() : null;
    return content.title === title && content.body === data.body;
  }
}

function json(value: unknown): Uint8Array {
  return strToU8(`${JSON.stringify(value, null, 2)}\n`);
}

function parseJson(data: Uint8Array): unknown {
  try {
    return JSON.parse(strFromU8(data)) as unknown;
  } catch {
    return undefined;
  }
}

function parseDate(value: string | undefined): number | null {
  if (value === undefined) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Same vault (hence same data key) if either sealed copy is identical: changing the passphrase
 * re-seals only one copy, a new recovery key only the other.
 */
function sameVault(
  current: { dekByPassphrase: string; dekByRecoveryKey: string } | null,
  incoming: { dekByPassphrase: string; dekByRecoveryKey: string },
): boolean {
  return (
    current !== null &&
    (current.dekByPassphrase === incoming.dekByPassphrase ||
      current.dekByRecoveryKey === incoming.dekByRecoveryKey)
  );
}

/** Unzips with limits: a crafted archive cannot exhaust memory ("zip bomb"). */
function readZip(zip: Uint8Array): Unzipped {
  let count = 0;
  let total = 0;
  try {
    return unzipSync(zip, {
      filter: (file) => {
        count += 1;
        total += file.originalSize;
        if (count > MAX_IMPORT_FILES || total > MAX_UNCOMPRESSED_BYTES) {
          throw new AppError(413, 'PAYLOAD_TOO_LARGE', 'L’archivio è troppo grande da importare.');
        }
        // Skip folders and macOS metadata.
        return !file.name.endsWith('/') && !file.name.startsWith('__MACOSX/');
      },
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(400, 'BAD_REQUEST', 'Il file non è un archivio ZIP valido.');
  }
}
