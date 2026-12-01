/**
 * Turns what the user typed into a safe FTS5 MATCH expression.
 *
 * Every word becomes a quoted prefix term ("subnet"*), all terms must match (AND). Quoting means
 * FTS5 operators typed by the user (NOT, NEAR, column filters, parentheses) are treated as plain
 * words: no syntax errors, no surprises. `"frasi tra virgolette"` are kept as exact phrases.
 * Returns null when nothing searchable remains.
 */
export function buildFtsQuery(input: string): string | null {
  const terms: string[] = [];
  const phraseRe = /"([^"]+)"/g;
  for (const match of input.matchAll(phraseRe)) {
    const words = tokenize(match[1] ?? '');
    if (words.length > 0) terms.push(`"${words.join(' ')}"`);
  }
  for (const word of tokenize(input.replace(phraseRe, ' '))) {
    terms.push(`"${word}"*`);
  }
  return terms.length === 0 ? null : terms.join(' AND ');
}

/** Words of letters and digits (the same characters the unicode61 tokenizer indexes). */
export function tokenize(text: string): string[] {
  return (text.match(/[\p{L}\p{N}]+/gu) ?? []).map((word) => word.toLowerCase());
}

/** Lower-case and without accents: the same folding FTS5 applies, for in-memory matching. */
export function foldForSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/**
 * In-memory equivalent of the FTS query, used for private entries (never indexed on disk):
 * every searched word must appear as the start of a word in the text.
 */
export function matchesAllTerms(text: string, input: string): boolean {
  const words = new Set(tokenize(foldForSearch(text)));
  const haystack = [...words];
  const phrases = [...input.matchAll(/"([^"]+)"/g)].map((match) =>
    tokenize(foldForSearch(match[1] ?? '')).join(' '),
  );
  const folded = tokenize(foldForSearch(text)).join(' ');
  if (phrases.some((phrase) => phrase !== '' && !folded.includes(phrase))) return false;
  const terms = tokenize(foldForSearch(input.replace(/"[^"]+"/g, ' ')));
  return terms.every((term) => haystack.some((word) => word.startsWith(term)));
}

/** Snippet markers, the same ones the FTS5 snippet() call uses. */
export const MARK_START = '\u0001';
export const MARK_END = '\u0002';

/**
 * A ~2×radius character window around the first searched word in `text`, with every matching
 * word wrapped in markers (used for private entries, which FTS5 never sees).
 */
export function highlightSnippet(text: string, input: string, radius = 60): string {
  const terms = tokenize(foldForSearch(input.replace(/"/g, ' ')));
  const flat = text.replace(/\s+/g, ' ').trim();
  const words = [...flat.matchAll(/[\p{L}\p{N}]+/gu)];
  const isHit = (word: string) => terms.some((term) => foldForSearch(word).startsWith(term));
  const first = words.find((match) => isHit(match[0]));
  const center = first?.index ?? 0;
  const start = Math.max(0, center - radius);
  const end = Math.min(flat.length, center + radius);
  let out = '';
  let cursor = start;
  for (const match of words) {
    const index = match.index;
    if (index < start || index + match[0].length > end) continue;
    if (!isHit(match[0])) continue;
    out += flat.slice(cursor, index) + MARK_START + match[0] + MARK_END;
    cursor = index + match[0].length;
  }
  out += flat.slice(cursor, end);
  return `${start > 0 ? '…' : ''}${out}${end < flat.length ? '…' : ''}`;
}
