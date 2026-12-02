/**
 * Cloze deletions in the Anki syntax: `{{c1::risposta}}` or `{{c1::risposta::suggerimento}}`.
 * Every distinct number becomes one card; the other deletions of the same text stay visible.
 */

const CLOZE_PATTERN = /\{\{c(\d{1,2})::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g;

/** Card numbers found in the text, ascending ("c1", "c3" → [1, 3]). */
export function clozeOrdinals(text: string): number[] {
  const ordinals = new Set<number>();
  for (const match of text.matchAll(CLOZE_PATTERN)) {
    const ordinal = Number(match[1]);
    if (ordinal >= 1 && (match[2] ?? '').trim() !== '') ordinals.add(ordinal);
  }
  return [...ordinals].sort((a, b) => a - b);
}

export type ClozeSegment =
  | { kind: 'text'; text: string }
  /** The deletion being asked: shown as a blank (with the hint) on the question side. */
  | { kind: 'blank'; hint: string | null }
  /** The deletion being asked, revealed on the answer side. */
  | { kind: 'answer'; text: string };

/**
 * The text of card `ordinal`, split into segments the UI renders without HTML: plain text, the
 * blank (question) or the highlighted answer. Other deletions show their answer as plain text.
 */
export function renderCloze(
  text: string,
  ordinal: number,
  side: 'question' | 'answer',
): ClozeSegment[] {
  const segments: ClozeSegment[] = [];
  let last = 0;
  const pushText = (value: string) => {
    if (value === '') return;
    const previous = segments.at(-1);
    if (previous?.kind === 'text') previous.text += value;
    else segments.push({ kind: 'text', text: value });
  };
  for (const match of text.matchAll(CLOZE_PATTERN)) {
    pushText(text.slice(last, match.index));
    last = match.index + match[0].length;
    const answer = match[2] ?? '';
    if (Number(match[1]) !== ordinal) {
      pushText(answer);
    } else if (side === 'question') {
      const hint = match[3]?.trim();
      segments.push({ kind: 'blank', hint: hint === undefined || hint === '' ? null : hint });
    } else {
      segments.push({ kind: 'answer', text: answer });
    }
  }
  pushText(text.slice(last));
  return segments;
}

/** One-line preview of a cloze text (deletions shown as their answers). */
export function clozePlainText(text: string): string {
  return text.replace(CLOZE_PATTERN, (_match, _ordinal: string, answer: string) => answer);
}
