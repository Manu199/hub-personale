import { useQuery } from '@tanstack/react-query';
import type { Book } from '@qg/shared';
import { fileUrl } from '@/features/drive/api';
import { readCover, saveCover } from '@/lib/book-cover-store';

/** Pixels of a cover: 2:3 like the tile, sharp on a phone's dense screen. */
const WIDTH = 480;
const HEIGHT = 720;

/** One PDF at a time: a full shelf must not fill the memory of a phone. */
let last: Promise<unknown> = Promise.resolve();

async function drawCover(path: string): Promise<string> {
  // pdf.js is big: it is loaded only when a cover has to be drawn.
  const { PdfBook } = await import('./pdf');
  const book = await PdfBook.open(fileUrl(path, true));
  try {
    const page = await book.draw(1, { width: WIDTH, height: HEIGHT });
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No canvas');
    context.fillStyle = 'white';
    context.fillRect(0, 0, WIDTH, HEIGHT);
    // Pages shaped like a book fill the tile; slides and square pages are shown whole.
    const bookShaped = book.ratio > 0.55 && book.ratio < 0.8;
    const across = WIDTH / page.width;
    const down = HEIGHT / page.height;
    const scale = bookShaped ? Math.max(across, down) : Math.min(across, down);
    const width = page.width * scale;
    const height = page.height * scale;
    context.drawImage(page, (WIDTH - width) / 2, (HEIGHT - height) / 2, width, height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    book.close();
  }
}

async function loadCover({ id, size, path }: Book): Promise<string> {
  const saved = await readCover(id, size);
  if (saved) return saved;
  const drawing = last.then(() => drawCover(path));
  last = drawing.catch(() => undefined);
  const image = await drawing;
  await saveCover(id, size, image);
  return image;
}

/** First page of the PDF as an image; undefined until it is ready, or when it cannot be drawn. */
export function useCover(book: Book, visible: boolean): string | undefined {
  return useQuery({
    queryKey: ['book-cover', book.id, book.size],
    queryFn: () => loadCover(book),
    enabled: visible,
    staleTime: Infinity,
    retry: false,
  }).data;
}
