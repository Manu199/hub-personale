import { blankOutCode } from '@qg/shared';

/** Pseudo-protocols understood by MarkdownView's link renderer. */
export const WIKI_LINK_PREFIX = 'qg-link:';
export const TAG_LINK_PREFIX = 'qg-tag:';

const WIKI_LINK = /\[\[([^[\]|#^\n]+)(#[^[\]|\n]*)?(?:\|([^[\]\n]*))?\]\]/g;
const HASHTAG = /(?<![\p{L}\p{N}_&/#\]])#([\p{L}\p{N}_-]+(?:\/[\p{L}\p{N}_-]+)*)/gu;

/**
 * Rewrites `[[Titolo|testo]]` and `#tag` (outside code) as Markdown links with our pseudo
 * protocols, so the renderer can turn them into in-app links. Positions are found on a copy with
 * code blanked out, then replaced in the original text, so code blocks are left untouched.
 */
export function linkifyDiaryMarkdown(markdown: string): string {
  const blanked = blankOutCode(markdown);
  const replacements: { start: number; end: number; text: string }[] = [];

  for (const match of blanked.matchAll(WIKI_LINK)) {
    const target = (match[1] ?? '').trim();
    if (target === '') continue;
    const label = (match[3] ?? '').trim() || `${target}${match[2] ?? ''}`;
    replacements.push({
      start: match.index,
      end: match.index + match[0].length,
      text: `[${escapeLabel(label)}](${WIKI_LINK_PREFIX}${encodeURIComponent(target)})`,
    });
  }
  for (const match of blanked.matchAll(HASHTAG)) {
    const tag = match[1] ?? '';
    if (/^[\p{N}/]+$/u.test(tag)) continue; // "#42" is not a tag
    const start = match.index;
    if (replacements.some((r) => start >= r.start && start < r.end)) continue;
    replacements.push({
      start,
      end: start + match[0].length,
      text: `[#${escapeLabel(tag)}](${TAG_LINK_PREFIX}${encodeURIComponent(tag.toLowerCase())})`,
    });
  }

  replacements.sort((a, b) => a.start - b.start);
  let out = '';
  let cursor = 0;
  for (const replacement of replacements) {
    out += markdown.slice(cursor, replacement.start) + replacement.text;
    cursor = replacement.end;
  }
  return out + markdown.slice(cursor);
}

function escapeLabel(label: string): string {
  return label.replace(/[[\]\\]/g, (char) => `\\${char}`);
}
