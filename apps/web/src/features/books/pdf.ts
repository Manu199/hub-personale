import {
  getDocument,
  GlobalWorkerOptions,
  PasswordException,
  type PDFDocumentProxy,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
// The "legacy" build also runs on Safari versions a few years old.
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { Size } from './fold';

GlobalWorkerOptions.workerSrc = workerUrl;

/** Pages drawn and kept on each side of the current one. */
const KEEP = 4;
/** Safari refuses canvases that are too big, and a book never needs more. */
const MAX_PIXELS = 8_000_000;

/** A PDF open for reading: draws pages as canvases and keeps the ones around the current page. */
export class PdfBook {
  private readonly ready = new Map<number, HTMLCanvasElement>();
  private readonly pending = new Map<number, Promise<HTMLCanvasElement>>();
  private box: Size = { width: 0, height: 0 };

  private constructor(
    private readonly document: PDFDocumentProxy,
    /** Width / height of the first page: the shape of the book. */
    readonly ratio: number,
  ) {}

  static async open(url: string): Promise<PdfBook> {
    const document = await getDocument({
      url,
      // Only the pieces of the file the pages on screen need: a 200 MB scan opens at once.
      rangeChunkSize: 512 * 1024,
      disableAutoFetch: true,
      disableStream: true,
      // Files published by the `pdfjsAssets` plugin (vite.config.ts). No WebAssembly: the
      // site's CSP forbids it, pdf.js has JavaScript versions of the same decoders.
      useWasm: false,
      wasmUrl: '/pdfjs/wasm/',
      cMapUrl: '/pdfjs/cmaps/',
      standardFontDataUrl: '/pdfjs/standard_fonts/',
    }).promise;
    const first = (await document.getPage(1)).getViewport({ scale: 1 });
    return new PdfBook(document, first.width / first.height);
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
    for (const other of [...this.ready.keys()]) {
      if (Math.abs(other - page) > KEEP) this.ready.delete(other);
    }
    for (const other of [page, page + 1, page + 2, page - 1, page + 3, page - 2]) {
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

  close(): void {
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
