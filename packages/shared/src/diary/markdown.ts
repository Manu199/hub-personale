/**
 * Pure helpers on the Markdown body of a diary entry, shared by API (indexing) and web (editor).
 * Conventions follow Obsidian, so exported notes behave the same there:
 * - tags: `#tag`, hierarchical `#scuola/reti`; letters, digits, `_`, `-`; not only digits;
 * - links: `[[Titolo]]`, `[[Titolo|testo mostrato]]`, `[[Titolo#sezione]]`;
 * - nothing inside code (fenced blocks or `inline code`) counts.
 */

export const TAG_MAX_LENGTH = 64;

/** One tag path: segments of letters, digits, `_` or `-`, separated by `/`. */
export const TAG_PATTERN = /^[\p{L}\p{N}_-]+(?:\/[\p{L}\p{N}_-]+)*$/u;

/** Lower-case, trimmed, without a leading `#`; returns null when it is not a valid tag. */
export function normalizeTag(raw: string): string | null {
  const tag = raw.trim().replace(/^#/, '').toLowerCase();
  if (tag.length === 0 || tag.length > TAG_MAX_LENGTH) return null;
  if (!TAG_PATTERN.test(tag)) return null;
  // Obsidian ignores purely numeric tags (#2026 is a year, #1 an issue number).
  if (/^[\p{N}/]+$/u.test(tag)) return null;
  return tag;
}

/** Replaces code (fenced blocks and inline spans) with spaces, keeping offsets intact. */
export function blankOutCode(markdown: string): string {
  const blank = (match: string) => match.replace(/[^\n]/g, ' ');
  return markdown
    .replace(/^(\s*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^\s*\2[^\n]*$|(?![\s\S]))/gm, blank)
    .replace(/(`+)[^`\n]+?\1/g, blank);
}

const HASHTAG = /(?<![\p{L}\p{N}_&/#\]])#([\p{L}\p{N}_-]+(?:\/[\p{L}\p{N}_-]+)*)/gu;

/** Distinct tags written in the text, in order of first appearance. */
export function extractHashtags(markdown: string): string[] {
  const tags = new Set<string>();
  for (const match of blankOutCode(markdown).matchAll(HASHTAG)) {
    const tag = normalizeTag(match[1] ?? '');
    if (tag) tags.add(tag);
  }
  return [...tags];
}

const WIKI_LINK = /\[\[([^[\]|#^\n]+)(?:#[^[\]|\n]*)?(?:\|[^[\]\n]*)?\]\]/g;

/** Distinct link targets (titles as written, trimmed), in order of first appearance. */
export function extractWikiLinks(markdown: string): string[] {
  const seen = new Set<string>();
  const targets: string[] = [];
  for (const match of blankOutCode(markdown).matchAll(WIKI_LINK)) {
    const target = (match[1] ?? '').trim();
    const key = normalizeTitle(target);
    if (key !== '' && !seen.has(key)) {
      seen.add(key);
      targets.push(target);
    }
  }
  return targets;
}

/** Key used to match `[[links]]` with entry titles: case-insensitive, collapsed spaces. */
export function normalizeTitle(title: string): string {
  return title.trim().replace(/\s+/g, ' ').toLocaleLowerCase('it-IT');
}

/** A short plain-text preview of Markdown (for timeline cards). */
export function plainExcerpt(markdown: string, maxLength = 220): string {
  const text = markdown
    .replace(/^(\s*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^\s*\2[^\n]*$|(?![\s\S]))/gm, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ') // images
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2') // [[target|alias]] → alias
    .replace(/\[\[([^\]]+)\]\]/g, '$1') // [[target]] → target
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // [text](url) → text
    .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/gm, '') // block markers
    .replace(/(\*\*|__|\*|_|~~|`)/g, '') // emphasis and code marks
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
