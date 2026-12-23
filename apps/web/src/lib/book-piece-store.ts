/**
 * Pieces of the PDFs read last, kept on this device: opening the same book again does not wait
 * for the server. One cache per version of a file, so a replaced book never mixes with the old one.
 */
const PREFIX = 'qg-book-pieces-';
const MAX_BOOKS = 3;
/** Pieces of 512 KB: at most 100 MB a book. */
const MAX_PIECES = 200;
/** Every opening starts from the first pieces ever read (index, page list): never thrown away. */
const KEEP_FIRST = 10;

const pieceKey = (index: number) => `/book-pieces/${String(index)}`;

export interface PieceStore {
  read: (index: number) => Promise<Uint8Array | null>;
  save: (index: number, bytes: Uint8Array<ArrayBuffer>) => Promise<void>;
}

/** Null where the browser has no Cache Storage (plain http, Safari in private mode). */
export async function openPieces(id: number, version: string): Promise<PieceStore | null> {
  if (!('caches' in window)) return null;
  try {
    const name = `${PREFIX}${String(id)}-${encodeURIComponent(version)}`;
    const others = (await window.caches.keys()).filter(
      (key) => key.startsWith(PREFIX) && key !== name,
    );
    const sameBook = others.filter((key) => key.startsWith(`${PREFIX}${String(id)}-`));
    const older = others.filter((key) => !sameBook.includes(key));
    const excess = older.slice(0, Math.max(0, older.length - (MAX_BOOKS - 1)));
    await Promise.all([...sameBook, ...excess].map((key) => window.caches.delete(key)));
    const cache = await window.caches.open(name);
    return {
      read: async (index) => {
        const found = await cache.match(pieceKey(index)).catch(() => undefined);
        return found ? new Uint8Array(await found.arrayBuffer()) : null;
      },
      save: async (index, bytes) => {
        try {
          await cache.put(pieceKey(index), new Response(bytes));
          const saved = await cache.keys();
          const oldest = saved[KEEP_FIRST];
          if (saved.length > MAX_PIECES && oldest) await cache.delete(oldest);
        } catch {
          // Device full: the book is read from the server as before.
        }
      },
    };
  } catch {
    return null;
  }
}

/** At logout nothing of the owner's books stays on the device. */
export function forgetPieces(): void {
  if (!('caches' in window)) return;
  void window.caches
    .keys()
    .then((keys) =>
      Promise.all(
        keys.filter((key) => key.startsWith(PREFIX)).map((key) => window.caches.delete(key)),
      ),
    )
    .catch(() => undefined);
}
