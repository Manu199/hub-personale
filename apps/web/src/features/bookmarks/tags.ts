/** "#reti, scuola  video" → ["reti", "scuola", "video"] (the server validates and normalizes). */
export function parseTagInput(text: string): string[] {
  return text
    .split(/[\s,]+/)
    .map((tag) => tag.replace(/^#/, '').trim())
    .filter(Boolean);
}

export function formatTags(tags: readonly string[]): string {
  return tags.map((tag) => `#${tag}`).join(' ');
}
