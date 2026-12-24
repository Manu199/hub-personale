import {
  getDocument,
  GlobalWorkerOptions,
  PasswordException,
  PDFDataRangeTransport,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
// The "legacy" build also runs on Safari versions a few years old; the worker is the same one
// with a shortcut to find a page (vite.config.ts).
import workerUrl from 'virtual:pdf-worker-url';
import type { Book } from '@qg/shared';
import { fileUrl } from '@/features/drive/api';
import { openPieces } from '@/lib/book-piece-store';
import type { Size } from './fold';
import { FilePieces, PIECE_SIZE } from './pieces';
import type { Area } from './zoom';

GlobalWorkerOptions.workerSrc = workerUrl;

/** Pages drawn and kept on each side of the current one. */
const KEEP = 4;
/** Safari refuses canvases that are too big, and a book never needs more. */
const MAX_PIXELS = 8_000_000;
/** Pages kept ready to be drawn larger. */
const KEEP_ENLARGED = 3;

/** Gives pdf.js the parts of the file it asks for. */
class PieceTransport extends PDFDataRangeTransport {
  /** Set once the book is open: from then on a lost connection only delays a page. */
  patient = false;
  /** Rejects when a part needed to open the book cannot be read. */
  readonly failure: Promise<never>;
  private fail: (error: unknown) => void = () => undefined;

  constructor(
    private readonly pieces: FilePieces,
    size: number,
  ) {
    super(size, null);
    this.failure = new Promise((_, reject) => {
      this.fail = reject;
    });
    this.failure.catch(() => undefined);
  }

  override requestDataRange(begin: number, end: number): void {
    const reading = this.pieces.read(begin, end).catch((error: unknown) => {
      if (this.patient) return this.pieces.readPatiently(begin, end);
      throw error;
    });
    reading.then((bytes) => {
      this.onDataRange(begin, bytes);
    }, this.fail);
  }

  override abort(): void {
    this.pieces.close();
  }
}

/** A PDF open for reading: draws pages as canvases and keeps the ones around the current page. */
export class PdfBook {
  private readonly ready = new Map<number, HTMLCanvasElement>();
  private readonly pending = new Map<number, Promise<HTMLCanvasElement>>();
  /** Pages enlarged lately: their pictures stay decoded, to draw another part quickly. */
  private readonly enlarged = new Map<number, PDFPageProxy>();
  /** The page `prepare` was last called for. */
  private around = 0;
  private box: Size = { width: 0, height: 0 };

  private constructor(
    private readonly document: PDFDocumentProxy,
    /** Width / height of the first page: the shape of the book. */
    readonly ratio: number,
  ) {}

  /** `keep`: the parts read stay on this device, for the next opening. */
  static async open(
    { id, path, size, version }: Pick<Book, 'id' | 'path' | 'size' | 'version'>,
    keep: boolean,
  ): Promise<PdfBook> {
    const pieces = new FilePieces(
      fileUrl(path, true),
      size,
      keep ? openPieces(id, version) : Promise.resolve(null),
    );
    pieces.warmUp();
    const transport = new PieceTransport(pieces, size);
    const task = getDocument({
      range: transport,
      // Only the pieces of the file the pages on screen need: a 200 MB scan opens at once.
      rangeChunkSize: PIECE_SIZE,
      disableAutoFetch: true,
      disableStream: true,
      // Files published by the `pdfjsAssets` plugin (vite.config.ts). No WebAssembly: the
      // site's CSP forbids it, pdf.js has JavaScript versions of the same decoders.
      useWasm: false,
      wasmUrl: '/pdfjs/wasm/',
      cMapUrl: '/pdfjs/cmaps/',
      standardFontDataUrl: '/pdfjs/standard_fonts/',
    });
    try {
      const open = async () => {
        const document = await task.promise;
        const first = (await document.getPage(1)).getViewport({ scale: 1 });
        return new PdfBook(document, first.width / first.height);
      };
      const book = await Promise.race([open(), transport.failure]);
      transport.patient = true;
      return book;
    } catch (error) {
      pieces.close();
      void task.destroy();
      throw error;
    }
  }

  get pages(): number {
    return this.document.numPages;
  }

  /** Size of a page on screen: changing it (rotation, window) throws the drawn pages away. */
  resize(box: Size): void {
    if (box.width === this.box.width && box.height === this.box.height) return;
    this.box = box;
    this.ready.clear();
    this.pending.clear();
  }

  /** A page already drawn, to show without waiting. */
  peek(page: number): HTMLCanvasElement | undefined {
    return this.ready.get(page);
  }

  page(page: number): Promise<HTMLCanvasElement> {
    const done = this.ready.get(page);
    if (done) return Promise.resolve(done);
    const running = this.pending.get(page);
    if (running) return running;
    const drawing = this.draw(page, this.box).then(
      (canvas) => {
        if (this.pending.get(page) === drawing) {
          this.pending.delete(page);
          this.ready.set(page, canvas);
        }
        return canvas;
      },
      (error: unknown) => {
        if (this.pending.get(page) === drawing) this.pending.delete(page);
        throw error;
      },
    );
    this.pending.set(page, drawing);
    return drawing;
  }

  /** Draws the neighbours in advance, so a turned page is already there; forgets far ones. */
  async prepare(page: number): Promise<void> {
    this.around = page;
    for (const other of [...this.ready.keys()]) {
      if (Math.abs(other - page) > KEEP) this.ready.delete(other);
    }
    for (const other of [page, page + 1, page + 2, page - 1, page + 3, page - 2]) {
      // The reader has moved on: the pages around the new place come first.
      if (this.around !== page) return;
      if (other >= 1 && other <= this.pages) await this.page(other).catch(() => undefined);
    }
  }

  /** A page as large as it fits in `box` (CSS pixels), sharp on dense screens. */
  async draw(number: number, box: Size): Promise<HTMLCanvasElement> {
    const page = await this.document.getPage(number);
    const natural = page.getViewport({ scale: 1 });
    const fit = Math.min(box.width / natural.width, box.height / natural.height);
    const cssPixels = natural.width * natural.height * fit * fit;
    const density = Math.min(window.devicePixelRatio, 3, Math.sqrt(MAX_PIXELS / cssPixels));
    const viewport = page.getViewport({ scale: fit * density });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    canvas.style.width = `${String(natural.width * fit)}px`;
    canvas.style.height = `${String(natural.height * fit)}px`;
    await page.render({ canvas, viewport }).promise;
    page.cleanup();
    return canvas;
  }

  /**
   * A part of a page (in the coordinates of `box`, where the page is centred) drawn `scale`
   * times larger, placed over the page drawn by `draw`. Null when nothing of the page is there.
   */
  async drawPart(
    number: number,
    box: Size,
    part: Area,
    scale: number,
    signal: AbortSignal,
  ): Promise<HTMLCanvasElement | null> {
    if (number < 1 || number > this.pages) return null;
    const page = await this.document.getPage(number);
    signal.throwIfAborted();
    const natural = page.getViewport({ scale: 1 });
    const fit = Math.min(box.width / natural.width, box.height / natural.height);
    const width = natural.width * fit;
    const height = natural.height * fit;
    const pageLeft = (box.width - width) / 2;
    const pageTop = (box.height - height) / 2;
    const left = Math.max(pageLeft, part.x);
    const top = Math.max(pageTop, part.y);
    const shownWidth = Math.min(pageLeft + width, part.x + part.width) - left;
    const shownHeight = Math.min(pageTop + height, part.y + part.height) - top;
    if (shownWidth <= 1 || shownHeight <= 1) return null;
    this.enlarged.delete(number);
    this.enlarged.set(number, page);
    for (const [other, old] of this.enlarged) {
      if (this.enlarged.size <= KEEP_ENLARGED) break;
      this.enlarged.delete(other);
      old.cleanup();
    }
    const density = Math.min(
      scale * Math.min(window.devicePixelRatio, 3),
      Math.sqrt(MAX_PIXELS / (shownWidth * shownHeight)),
    );
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(shownWidth * density);
    canvas.height = Math.round(shownHeight * density);
    Object.assign(canvas.style, {
      position: 'absolute',
      left: `${String(left)}px`,
      top: `${String(top)}px`,
      width: `${String(shownWidth)}px`,
      height: `${String(shownHeight)}px`,
    });
    const viewport = page.getViewport({
      scale: fit * density,
      offsetX: (pageLeft - left) * density,
      offsetY: (pageTop - top) * density,
    });
    const task = page.render({ canvas, viewport });
    const cancel = () => {
      task.cancel();
    };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      await task.promise;
    } finally {
      signal.removeEventListener('abort', cancel);
    }
    return canvas;
  }

  close(): void {
    this.around = 0;
    this.enlarged.clear();
    this.ready.clear();
    this.pending.clear();
    void this.document.loadingTask.destroy();
  }
}

export function pdfErrorMessage(error: unknown): string {
  return error instanceof PasswordException
    ? 'Questo PDF è protetto da una password: togli la protezione e ricaricalo.'
    : 'Non riesco ad aprire il libro: controlla che il Drive sia raggiungibile e che il file sia un PDF valido.';
}
