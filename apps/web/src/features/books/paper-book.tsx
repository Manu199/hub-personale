import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react';
import type { Size } from './fold';
import { OpenBook, type OpenBookHandle } from './open-book';
import type { PdfBook } from './pdf';
import { useDetails } from './use-details';
import { clampView, MARGIN, type View } from './zoom';
import { ZoomSurface, type ZoomSurfaceHandle } from './zoom-surface';

export interface ReadingHandle {
  step: (forward: boolean) => void;
  toggleZoom: () => void;
}

export interface ReadingProps {
  ref: Ref<ReadingHandle>;
  book: PdfBook;
  page: number;
  /** Size of a page when it is not enlarged. */
  size: Size;
  room: Size;
  /** Pages with a bookmark. */
  marked: ReadonlySet<number>;
  onPageChange: (page: number) => void;
  onZoomChange: (zoomed: boolean) => void;
}

/** The book with pages to turn, in a room where it can be enlarged. */
export function PaperBook({
  ref,
  book,
  page,
  size,
  room,
  spread,
  marked,
  onPageChange,
  onZoomChange,
}: ReadingProps & { spread: boolean }) {
  const surface = useRef<ZoomSurfaceHandle>(null);
  const open = useRef<OpenBookHandle>(null);
  const content = { width: spread ? size.width * 2 : size.width, height: size.height };
  const { details, refine } = useDetails(book, size, room);

  const onRest = (view: View) => {
    const left = Math.floor(page / 2) * 2;
    refine(
      view,
      spread
        ? [
            { page: left, x: 0, y: 0 },
            { page: left + 1, x: size.width, y: 0 },
          ]
        : [{ page, x: 0, y: 0 }],
    );
    onZoomChange(view.scale > 1);
  };

  useImperativeHandle(ref, () => ({
    step: (forward) => {
      // Enlarged, the next page comes at once: the sheet would be larger than the screen.
      const atOnce = (surface.current?.view().scale ?? 1) > 1;
      if (forward) open.current?.next(atOnce);
      else open.current?.previous(atOnce);
    },
    toggleZoom: () => {
      surface.current?.toggleZoom();
    },
  }));

  // An enlarged page is read from its top.
  const shown = useRef(page);
  useLayoutEffect(() => {
    if (shown.current === page) return;
    shown.current = page;
    const view = surface.current?.view();
    if (!view || view.scale <= 1) return;
    surface.current?.moveTo({ ...view, x: spread ? MARGIN : view.x, y: MARGIN });
  });

  return (
    <ZoomSurface
      ref={surface}
      room={room}
      content={content}
      start={clampView({ scale: 1, x: 0, y: 0 }, content, room)}
      scrolls={false}
      // At the sides a tap turns the page.
      doubleTapAt={({ x }) => {
        const across = (x - (room.width - content.width) / 2) / content.width;
        return across >= 0.4 && across <= 0.6;
      }}
      onPinch={() => open.current?.letGo()}
      onRest={onRest}
    >
      <OpenBook
        ref={open}
        book={book}
        page={page}
        size={size}
        spread={spread}
        marked={marked}
        details={details}
        onPageChange={onPageChange}
      />
    </ZoomSurface>
  );
}
