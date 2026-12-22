/** Covers already drawn, kept on this device so the shelf shows them at once next time. */
const CACHE = 'qg-book-covers';

/** The size tells a replaced file from the one the cover was drawn from. */
const keyOf = (id: number, size: number) => `/book-covers/${String(id)}-${String(size)}`;

/** Safari in private mode and plain http have no Cache Storage: the cover is just drawn again. */
const open = async () =>
  'caches' in window ? await window.caches.open(CACHE).catch(() => null) : null;

export async function readCover(id: number, size: number): Promise<string | null> {
  const found = await (await open())?.match(keyOf(id, size)).catch(() => undefined);
  return found ? found.text() : null;
}

export async function saveCover(id: number, size: number, image: string): Promise<void> {
  const cache = await open();
  await cache?.put(keyOf(id, size), new Response(image)).catch(() => undefined);
}

/** At logout nothing of the owner's books stays on the device. */
export function forgetCovers(): void {
  if ('caches' in window) void window.caches.delete(CACHE).catch(() => false);
}
