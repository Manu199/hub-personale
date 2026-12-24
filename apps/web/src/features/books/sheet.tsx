import { useLayoutEffect, useRef } from 'react';
import type { Size } from './fold';
import type { PdfBook } from './pdf';

/** One side of a sheet. Page 0 or past the end: blank paper (or nothing beyond the covers). */
export function Sheet({
  book,
  page,
  size,
  marked,
  detail,
  wait = 0,
}: {
  book: PdfBook;
  page: number;
  size: Size;
  marked: boolean;
  /** The part on screen drawn again at the size it is enlarged to. */
  detail?: HTMLCanvasElement | undefined;
  /** Milliseconds before drawing: pages that only fly past are not drawn at all. */
  wait?: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const detailHost = useRef<HTMLDivElement>(null);
  const exists = page >= 1 && page <= book.pages;
  // The drawn canvas moves from one sheet to the next: a page is in a single place at a time.
  useLayoutEffect(() => {
    const element = host.current;
    if (!element || !exists) {
      element?.replaceChildren();
      return;
    }
    let current = true;
    let timer = 0;
    const ready = book.peek(page);
    element.replaceChildren(...(ready ? [ready] : []));
    const draw = () => {
      book.page(page).then(
        (canvas) => {
          if (current) element.replaceChildren(canvas);
        },
        () => undefined,
      );
    };
    if (!ready) {
      if (wait > 0) timer = window.setTimeout(draw, wait);
      else draw();
    }
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [book, page, size, exists, wait]);
  useLayoutEffect(() => {
    detailHost.current?.replaceChildren(...(detail ? [detail] : []));
  }, [detail]);
  return (
    <div className="absolute inset-0 overflow-hidden bg-paper">
      <div
        ref={host}
        className="flex size-full items-center justify-center"
        {...(exists ? { role: 'img', 'aria-label': `Pagina ${String(page)}` } : {})}
      />
      <div ref={detailHost} className="absolute inset-0" aria-hidden />
      {marked && (
        <span
          className="absolute top-0 right-5 h-9 w-4 bg-destructive [clip-path:polygon(0_0,100%_0,100%_100%,50%_78%,0_100%)]"
          aria-hidden
        />
      )}
    </div>
  );
}
