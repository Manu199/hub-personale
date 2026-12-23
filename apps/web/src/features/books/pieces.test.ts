import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PieceStore } from '@/lib/book-piece-store';
import { FilePieces, PIECE_SIZE } from './pieces';

/** Three pieces and a bit: every byte tells its position. */
const file = Uint8Array.from({ length: PIECE_SIZE * 3 + 100 }, (_, index) => index % 251);

function serve() {
  const asked: string[] = [];
  const answer = vi.fn((_url: string, init: RequestInit) => {
    const range = new Headers(init.headers).get('Range') ?? '';
    asked.push(range);
    const [start = 0, end = 0] = range.replace('bytes=', '').split('-').map(Number);
    return Promise.resolve(new Response(file.slice(start, end + 1), { status: 206 }));
  });
  vi.stubGlobal('fetch', answer);
  return { asked, answer };
}

function memoryStore() {
  const saved = new Map<number, Uint8Array>();
  const store: PieceStore = {
    read: (index) => Promise.resolve(saved.get(index) ?? null),
    save: (index, bytes) => {
      saved.set(index, bytes);
      return Promise.resolve();
    },
  };
  return { saved, store };
}

const same = (bytes: Uint8Array, begin: number, end: number) =>
  Buffer.compare(bytes, file.subarray(begin, end)) === 0;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('FilePieces', () => {
  it('asks neighbours in one request, the last short one included', async () => {
    const { asked } = serve();
    const pieces = new FilePieces('/file', file.length, Promise.resolve(null));
    expect(same(await pieces.read(PIECE_SIZE, file.length), PIECE_SIZE, file.length)).toBe(true);
    expect(asked).toEqual([`bytes=${String(PIECE_SIZE)}-${String(file.length - 1)}`]);
  });

  it('never asks twice for a piece already on its way', async () => {
    const { asked } = serve();
    const pieces = new FilePieces('/file', file.length, Promise.resolve(null));
    pieces.warmUp();
    expect(same(await pieces.read(0, PIECE_SIZE * 2), 0, PIECE_SIZE * 2)).toBe(true);
    expect(asked).toHaveLength(3);
  });

  it('reads from the device what it already has', async () => {
    const { asked } = serve();
    const { store, saved } = memoryStore();
    await new FilePieces('/file', file.length, Promise.resolve(store)).read(0, PIECE_SIZE * 2);
    expect([...saved.keys()]).toEqual([0, 1]);
    asked.length = 0;
    const again = new FilePieces('/file', file.length, Promise.resolve(store));
    expect(same(await again.read(0, PIECE_SIZE * 3), 0, PIECE_SIZE * 3)).toBe(true);
    expect(asked).toEqual([`bytes=${String(PIECE_SIZE * 2)}-${String(PIECE_SIZE * 3 - 1)}`]);
  });

  it('keeps at most four requests open', async () => {
    const { answer } = serve();
    const big = PIECE_SIZE * 20;
    let open = 0;
    let most = 0;
    answer.mockImplementation(async () => {
      open += 1;
      most = Math.max(most, open);
      await Promise.resolve();
      open -= 1;
      return new Response(new Uint8Array(PIECE_SIZE), { status: 206 });
    });
    const pieces = new FilePieces('/file', big, Promise.resolve(null));
    await Promise.all(
      Array.from({ length: 10 }, (_, n) =>
        pieces.read(n * 2 * PIECE_SIZE, (n * 2 + 1) * PIECE_SIZE),
      ),
    );
    expect(answer).toHaveBeenCalledTimes(10);
    expect(most).toBe(4);
  });

  it('refuses an error page instead of a piece, and a patient read tries again', async () => {
    vi.useFakeTimers();
    const { answer } = serve();
    answer.mockResolvedValueOnce(new Response('{}', { status: 502 }));
    const pieces = new FilePieces('/file', file.length, Promise.resolve(null));
    await expect(pieces.read(0, PIECE_SIZE)).rejects.toThrow('502');
    answer.mockRejectedValueOnce(new TypeError('offline'));
    const waiting = pieces.readPatiently(0, PIECE_SIZE);
    await vi.advanceTimersByTimeAsync(1000);
    expect(same(await waiting, 0, PIECE_SIZE)).toBe(true);
  });
});
