import type { TextPiece } from '@qg/shared';

/** Pages read from a school calendar: enough for any real one, and a stop for a huge file. */
const MAX_PAGES = 30;

/**
 * The text of a PDF: one line per row of the page, and each piece with its position. pdf.js is loaded only when a file is
 * chosen. A scanned PDF (only pictures) gives an empty string.
 */
export async function pdfText(file: File): Promise<{ text: string; pages: TextPiece[][] }> {
  const [{ getDocument, GlobalWorkerOptions }, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  GlobalWorkerOptions.workerSrc = worker.default;
  const document = await getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    // No WebAssembly: the site's CSP forbids it (see the books reader).
    useWasm: false,
    wasmUrl: '/pdfjs/wasm/',
    cMapUrl: '/pdfjs/cmaps/',
    standardFontDataUrl: '/pdfjs/standard_fonts/',
  }).promise;
  try {
    const lines: string[] = [];
    const pages: TextPiece[][] = [];
    for (let number = 1; number <= Math.min(document.numPages, MAX_PAGES); number += 1) {
      const page = await document.getPage(number);
      const content = await page.getTextContent();
      // Pieces on the same row (same baseline) make one line; tables come out row by row.
      const pieces: TextPiece[] = [];
      pages.push(pieces);
      const rows = new Map<number, { x: number; text: string }[]>();
      for (const item of content.items) {
        if (!('str' in item) || item.str.trim() === '') continue;
        pieces.push({
          x: Number(item.transform[4]),
          y: Number(item.transform[5]),
          text: item.str,
        });
        const y = Math.round(item.transform[5] / 3);
        const row = rows.get(y) ?? [];
        row.push({ x: Number(item.transform[4]), text: item.str });
        rows.set(y, row);
      }
      for (const y of [...rows.keys()].sort((a, b) => b - a)) {
        const row = (rows.get(y) ?? []).sort((a, b) => a.x - b.x);
        lines.push(row.map((piece) => piece.text).join(' '));
      }
      page.cleanup();
    }
    return { text: lines.join('\n'), pages };
  } finally {
    await document.loadingTask.destroy();
  }
}
