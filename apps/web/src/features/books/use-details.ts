import { useEffect, useRef, useState } from 'react';
import type { Point, Size } from './fold';
import type { PdfBook } from './pdf';
import { visibleArea, type View } from './zoom';

export interface PlacedPage extends Point {
  page: number;
}

/**
 * Sharp text at every size: when the pages stop, the part on screen (and a little around it) is
 * drawn again at that size and laid over the page. Drawing whole pages that large would need
 * canvases bigger than a phone accepts.
 */
export function useDetails(book: PdfBook, size: Size, room: Size) {
  const [details, setDetails] = useState<ReadonlyMap<number, HTMLCanvasElement>>(new Map());
  const drawing = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      drawing.current?.abort();
    },
    [],
  );

  const refine = (view: View, pages: PlacedPage[]) => {
    drawing.current?.abort();
    if (view.scale <= 1) {
      if (details.size > 0) setDetails(new Map());
      return;
    }
    const controller = new AbortController();
    drawing.current = controller;
    const area = visibleArea(view, room, 0.25);
    const wanted = new Set(pages.map(({ page }) => page));
    for (const { page, x, y } of pages) {
      const part = { ...area, x: area.x - x, y: area.y - y };
      book.drawPart(page, size, part, view.scale, controller.signal).then(
        (canvas) => {
          if (controller.signal.aborted) return;
          setDetails((before) => {
            const next = new Map([...before].filter(([key]) => wanted.has(key)));
            if (canvas) next.set(page, canvas);
            else next.delete(page);
            return next;
          });
        },
        () => undefined,
      );
    }
  };
  return { details, refine };
}
