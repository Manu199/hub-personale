/**
 * Lists that keep an order of their own (by date, newest first…) until the user drags a row:
 * from then on `position` says where the row goes. Rows never dragged (new ones, usually) have
 * no position and stay just before the first dragged row they would normally come before.
 */
export function manualOrder<T extends { position: number | null }>(automatic: readonly T[]): T[] {
  const rank = new Map(automatic.map((item, index) => [item, index]));
  const rankOf = (item: T) => rank.get(item) ?? 0;
  const result = automatic
    .filter((item) => item.position !== null)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || rankOf(a) - rankOf(b));
  if (result.length === 0) return [...automatic];
  for (const item of automatic) {
    if (item.position !== null) continue;
    const at = result.findIndex((other) => other.position !== null && rankOf(other) > rankOf(item));
    if (at === -1) result.push(item);
    else result.splice(at, 0, item);
  }
  return result;
}
