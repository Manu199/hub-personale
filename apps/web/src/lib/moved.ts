/** A copy of the list with the item at `index` moved by `delta` places. */
export function moved<T>(list: readonly T[], index: number, delta: number): T[] {
  const next = [...list];
  next.splice(index + delta, 0, ...next.splice(index, 1));
  return next;
}
