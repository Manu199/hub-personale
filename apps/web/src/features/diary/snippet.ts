const MARK_START = String.fromCharCode(1);
const MARK_END = String.fromCharCode(2);

export interface SnippetPart {
  text: string;
  hit: boolean;
}

/**
 * Splits a search snippet into plain and highlighted parts. The server wraps matched words in
 * the control characters \u0001…\u0002 (never present in normal text).
 */
export function snippetParts(text: string): SnippetPart[] {
  const parts: SnippetPart[] = [];
  let rest = text;
  while (rest !== '') {
    const start = rest.indexOf(MARK_START);
    const end = start === -1 ? -1 : rest.indexOf(MARK_END, start);
    if (start === -1 || end === -1) {
      parts.push({ text: rest.replaceAll(MARK_START, '').replaceAll(MARK_END, ''), hit: false });
      break;
    }
    if (start > 0) parts.push({ text: rest.slice(0, start), hit: false });
    parts.push({ text: rest.slice(start + 1, end), hit: true });
    rest = rest.slice(end + 1);
  }
  return parts;
}
