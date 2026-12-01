import YAML from 'yaml';
import { z } from 'zod';

/**
 * One diary entry as an Obsidian-compatible Markdown file:
 *
 *   ---
 *   id: 0193…
 *   title: Subnetting
 *   date: 2026-12-01T21:05:00+01:00
 *   category: Cose imparate
 *   tags: [scuola/reti]
 *   important: true
 *   ---
 *
 *   body…
 *
 * Exactly one blank line separates the frontmatter from the body, and the body is written
 * verbatim, so parse(serialize(x)) === x for every body (leading newlines and CRLF included).
 */

export interface EntryFrontmatter {
  id?: string;
  title?: string | null;
  date?: string;
  category?: string;
  tags?: string[];
  important?: boolean;
  pinned?: boolean;
  review?: boolean;
  private?: boolean;
  /** Present when the body is the encrypted payload of a private entry. */
  encrypted?: string;
  created?: string;
  updated?: string;
}

export function serializeEntryFile(frontmatter: EntryFrontmatter, body: string): string {
  const clean = Object.fromEntries(
    Object.entries(frontmatter).filter(([, value]) => value !== undefined && value !== false),
  );
  const yaml = YAML.stringify(clean, { lineWidth: 0, defaultStringType: 'PLAIN' });
  return `---\n${yaml}---\n\n${body}`;
}

/** Accepts what Obsidian and hand-written notes use, not only our own output. */
const frontmatterSchema = z
  .object({
    id: z.string().optional(),
    title: z.union([z.string(), z.number()]).nullable().optional(),
    date: z.union([z.string(), z.date()]).optional(),
    category: z.string().optional(),
    tags: z
      .union([z.array(z.union([z.string(), z.number()])), z.string()])
      .nullable()
      .optional(),
    important: z.boolean().optional(),
    pinned: z.boolean().optional(),
    review: z.boolean().optional(),
    private: z.boolean().optional(),
    encrypted: z.string().optional(),
    created: z.union([z.string(), z.date()]).optional(),
    updated: z.union([z.string(), z.date()]).optional(),
  })
  .loose();

export interface ParsedEntryFile {
  /** null when the file has no frontmatter at all (a plain Markdown note). */
  frontmatter: (EntryFrontmatter & { hasTitle: boolean }) | null;
  body: string;
}

export class EntryFileError extends Error {}

export function parseEntryFile(text: string): ParsedEntryFile {
  const content = text.startsWith('﻿') ? text.slice(1) : text;
  const opening = /^---\r?\n/.exec(content);
  if (!opening) return { frontmatter: null, body: content };

  const closing = /^---[ \t]*(\r?\n|$)/m;
  const rest = content.slice(opening[0].length);
  const match = closing.exec(rest);
  if (!match) throw new EntryFileError('Frontmatter non chiuso (manca la riga ---).');

  let raw: unknown;
  try {
    raw = YAML.parse(rest.slice(0, match.index)) ?? {};
  } catch {
    throw new EntryFileError('Frontmatter YAML non valido.');
  }
  const parsed = frontmatterSchema.safeParse(raw);
  if (!parsed.success) throw new EntryFileError('Frontmatter con campi non validi.');
  const data = parsed.data;

  let body = rest.slice(match.index + match[0].length);
  // Exactly one separator line is ours; anything after it belongs to the body.
  if (body.startsWith('\r\n')) body = body.slice(2);
  else if (body.startsWith('\n')) body = body.slice(1);

  const toIso = (value: string | Date): string =>
    value instanceof Date ? value.toISOString() : value;
  const tags =
    data.tags === undefined || data.tags === null
      ? undefined
      : (typeof data.tags === 'string' ? data.tags.split(/[,\s]+/) : data.tags.map(String)).filter(
          (tag) => tag.trim() !== '',
        );

  const frontmatter: EntryFrontmatter & { hasTitle: boolean } = {
    hasTitle: Object.hasOwn(data, 'title'),
    ...(data.id !== undefined ? { id: data.id } : {}),
    ...(data.title !== undefined ? { title: data.title === null ? null : String(data.title) } : {}),
    ...(data.date !== undefined ? { date: toIso(data.date) } : {}),
    ...(data.category !== undefined ? { category: data.category } : {}),
    ...(tags !== undefined ? { tags } : {}),
    ...(data.important !== undefined ? { important: data.important } : {}),
    ...(data.pinned !== undefined ? { pinned: data.pinned } : {}),
    ...(data.review !== undefined ? { review: data.review } : {}),
    ...(data.private !== undefined ? { private: data.private } : {}),
    ...(data.encrypted !== undefined ? { encrypted: data.encrypted } : {}),
    ...(data.created !== undefined ? { created: toIso(data.created) } : {}),
    ...(data.updated !== undefined ? { updated: toIso(data.updated) } : {}),
  };
  return { frontmatter, body };
}

/** A string usable as a file or folder name on Windows, macOS, Linux and in Nextcloud. */
export function safeFileName(name: string, fallback = 'Senza titolo'): string {
  const cleaned = name
    // Control characters (\p{Cc}) and these symbols are invalid in file names somewhere.
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/, '')
    .trim()
    .slice(0, 80)
    .trim();
  return cleaned === '' ? fallback : cleaned;
}
