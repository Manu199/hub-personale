import type { PieceStore } from '@/lib/book-piece-store';

export const PIECE_SIZE = 512 * 1024;
const MAX_WAIT_MS = 30_000;
/** The home server has a slow disk: a big book must not ask for everything at once. */
const MAX_REQUESTS = 4;

/**
 * Byte ranges of one file, read in whole pieces: each piece is asked once, neighbours that are
 * missing travel in one request, and what the device already has never leaves it.
 */
export class FilePieces {
  private readonly running = new Map<number, Promise<Uint8Array>>();
  private readonly left = new AbortController();
  private readonly count: number;
  private requests = 0;
  private readonly queue: (() => void)[] = [];

  constructor(
    private readonly url: string,
    private readonly size: number,
    private readonly store: Promise<PieceStore | null>,
  ) {
    this.count = Math.ceil(size / PIECE_SIZE);
  }

  /** A PDF is always opened from its two ends: asked together, before the reader needs them. */
  warmUp(): void {
    for (const index of new Set([0, this.count - 1])) {
      this.pieces(index, index + 1).catch(() => undefined);
    }
  }

  /** `begin` must be the start of a piece, as pdf.js always asks. */
  async read(begin: number, end: number): Promise<Uint8Array> {
    const first = Math.floor(begin / PIECE_SIZE);
    const parts = await this.pieces(first, Math.ceil(end / PIECE_SIZE));
    const bytes = new Uint8Array(end - begin);
    let at = first * PIECE_SIZE - begin;
    for (const part of parts) {
      const from = Math.max(0, -at);
      bytes.set(part.subarray(from, Math.min(part.length, end - begin - at)), at + from);
      at += part.length;
    }
    return bytes;
  }

  /** Like `read`, but a lost connection only delays the page: it tries again until closed. */
  async readPatiently(begin: number, end: number): Promise<Uint8Array> {
    for (let wait = 1000; ; wait = Math.min(wait * 2, MAX_WAIT_MS)) {
      try {
        return await this.read(begin, end);
      } catch (error) {
        if (this.closed()) throw error;
        await new Promise((resolve) => setTimeout(resolve, wait));
        if (this.closed()) throw error;
      }
    }
  }

  private closed(): boolean {
    return this.left.signal.aborted;
  }

  close(): void {
    this.left.abort();
  }

  private async pieces(first: number, end: number): Promise<Uint8Array[]> {
    const wanted = Array.from({ length: end - first }, (_, offset) => first + offset);
    // Registered before any wait, so two callers never ask for the same piece.
    const missing = wanted.filter((index) => !this.running.has(index));
    if (missing.length > 0) {
      const loading = this.load(missing);
      for (const index of missing) {
        const piece = loading.then((found) => {
          const bytes = found.get(index);
          if (!bytes) throw new Error('Missing piece');
          return bytes;
        });
        this.running.set(index, piece);
        const forget = () => this.running.delete(index);
        piece.then(forget, forget);
      }
    }
    return Promise.all(
      wanted.map((index) => this.running.get(index) ?? Promise.reject(new Error('Missing piece'))),
    );
  }

  private async load(indexes: number[]): Promise<Map<number, Uint8Array>> {
    const store = await this.store;
    const found = new Map<number, Uint8Array>();
    await Promise.all(
      indexes.map(async (index) => {
        const saved = await store?.read(index);
        if (saved?.length === this.lengthOf(index)) found.set(index, saved);
      }),
    );
    const runs: number[][] = [];
    for (const index of indexes) {
      if (found.has(index)) continue;
      const run = runs.at(-1);
      if (run?.at(-1) === index - 1) run.push(index);
      else runs.push([index]);
    }
    await Promise.all(
      runs.map(async (run) => {
        const start = (run[0] ?? 0) * PIECE_SIZE;
        const length = run.reduce((sum, index) => sum + this.lengthOf(index), 0);
        const body = await this.inTurn(() => this.ask(start, length));
        for (const index of run) {
          const at = index * PIECE_SIZE - start;
          const bytes = body.slice(at, at + this.lengthOf(index));
          found.set(index, bytes);
          void store?.save(index, bytes);
        }
      }),
    );
    return found;
  }

  private async ask(start: number, length: number): Promise<Uint8Array> {
    const response = await fetch(this.url, {
      headers: { Range: `bytes=${String(start)}-${String(start + length - 1)}` },
      signal: this.left.signal,
    });
    const body = new Uint8Array(await response.arrayBuffer());
    if (response.status !== 206 || body.length !== length)
      throw new Error(`Range refused (${String(response.status)})`);
    return body;
  }

  private async inTurn<T>(work: () => Promise<T>): Promise<T> {
    if (this.requests < MAX_REQUESTS) this.requests += 1;
    // The one that ends hands over its place.
    else await new Promise<void>((resolve) => this.queue.push(resolve));
    try {
      return await work();
    } finally {
      const next = this.queue.shift();
      if (next) next();
      else this.requests -= 1;
    }
  }

  private lengthOf(index: number): number {
    return Math.min(PIECE_SIZE, this.size - index * PIECE_SIZE);
  }
}
