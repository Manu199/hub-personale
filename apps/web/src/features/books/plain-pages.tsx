import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import type { ReadingProps } from './paper-book';
import { Sheet } from './sheet';
import { useDetails } from './use-details';
import { clampView, MARGIN, type View } from './zoom';
import { ZoomSurface, type ZoomSurfaceHandle } from './zoom-surface';

const GAP = 10;
/** A page must stay near the screen this long to be drawn (fast scrolling skips the others). */
const WAIT_MS = 90;

/** The plain PDF: a column of pages to scroll, with nothing to turn. */
export function PlainPages({
  ref,
  book,
  page,
  size,
  room,
  marked,
  onPageChange,
  onZoomChange,
}: ReadingProps) {
  const surface = useRef<ZoomSurfaceHandle>(null);
  const pitch = size.height + GAP;
  const content = { width: size.width, height: book.pages * pitch - GAP };
  const { details, refine } = useDetails(book, size, room);

  const topOf = (target: number, view: View): View => ({
    ...view,
    y: MARGIN - (target - 1) * pitch * view.scale,
  });
  /** First and last page touching the screen. */
  const rangeOf = ({ scale, y }: View) => {
    const at = (screenY: number) => Math.floor((screenY - y) / scale / pitch) + 1;
    const inside = (value: number) => Math.max(1, Math.min(book.pages, value));
    return { first: inside(at(0)), last: inside(at(room.height)) };
  };
  /** The page being read: the first with its middle on screen, or the last at the very end. */
  const readAt = (view: View): number => {
    if (view.y <= clampView({ ...view, y: -Infinity }, content, room).y + 1) return book.pages;
    const middle = Math.ceil((-view.y / view.scale - size.height / 2) / pitch) + 1;
    return Math.max(1, Math.min(book.pages, middle));
  };

  const [start] = useState(() => clampView(topOf(page, { scale: 1, x: 0, y: 0 }), content, room));
  const [range, setRange] = useState(() => rangeOf(start));
  /** The page last shown or told: a different one was asked from outside. */
  const known = useRef(page);

  const follow = (view: View) => {
    const next = rangeOf(view);
    if (next.first !== range.first || next.last !== range.last) setRange(next);
  };
  const onMove = (view: View) => {
    follow(view);
    const reading = readAt(view);
    if (reading === known.current) return;
    known.current = reading;
    onPageChange(reading);
  };
  const onRest = (view: View) => {
    const { first, last } = rangeOf(view);
    const pages = [];
    for (let number = first; number <= last; number += 1) {
      pages.push({ page: number, x: 0, y: (number - 1) * pitch });
    }
    refine(view, pages);
    onZoomChange(view.scale > 1);
  };

  useLayoutEffect(() => {
    if (known.current === page) return;
    known.current = page;
    const view = surface.current?.view();
    if (!view) return;
    surface.current?.moveTo(topOf(page, view));
    const moved = surface.current?.view();
    if (moved) follow(moved);
  });
  useEffect(() => {
    void book.prepare(page);
  }, [book, page, size]);

  useImperativeHandle(ref, () => ({
    step: (forward) => {
      onPageChange(page + (forward ? 1 : -1));
    },
    toggleZoom: () => {
      surface.current?.toggleZoom();
    },
  }));

  const shown = [];
  for (let number = range.first - 1; number <= range.last + 1; number += 1) {
    if (number >= 1 && number <= book.pages) shown.push(number);
  }
  return (
    <ZoomSurface
      ref={surface}
      room={room}
      content={content}
      start={start}
      scrolls
      doubleTapAt={() => true}
      onMove={onMove}
      onRest={onRest}
    >
      {shown.map((number) => (
        <div
          key={number}
          className="absolute left-0 shadow-sm"
          style={{ ...size, top: (number - 1) * pitch }}
        >
          <Sheet
            book={book}
            page={number}
            size={size}
            marked={marked.has(number)}
            detail={details.get(number)}
            wait={WAIT_MS}
          />
        </div>
      ))}
    </ZoomSurface>
  );
}
