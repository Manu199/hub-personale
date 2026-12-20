import { useReducedMotion } from 'motion/react';
import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type Ref,
} from 'react';
import { cn } from '@/lib/utils';
import {
  cornerPoint,
  foldPage,
  gradientFrom,
  growPolygon,
  polygonCss,
  type Corner,
  type Point,
  type Size,
} from './fold';
import type { PdfBook } from './pdf';

const TURN_MS = 750;
/** Finger travel before a touch becomes a page turn. */
const DRAG_START = 6;
/** Fraction of the turn after which letting go completes it (less with a quick flick). */
const COMPLETE_AT = 0.35;
const FLICK_SPEED = 0.4;
/** Shadow of the lifted paper: flat shapes, one inside the other. A blur would halve the frames. */
const CAST_SHADOWS = [1, 2.5, 4.5, 7];
const SHADOW_ROOM = 12;

export interface OpenBookHandle {
  next: () => void;
  previous: () => void;
}

/**
 * The open book. One page at a time on a phone, two facing pages when `spread`; turning a page
 * folds the paper (see `fold.ts`) following the finger, or by itself on a tap at the sides.
 * «Views» are what can be seen without turning: one page, or a pair (the cover alone, then 2–3…).
 * During a turn the sheet between two views is moved by writing styles directly: React renders
 * only when it starts and when it ends.
 */
export function OpenBook({
  ref,
  book,
  page,
  size,
  spread,
  marked,
  onPageChange,
}: {
  ref: Ref<OpenBookHandle>;
  book: PdfBook;
  page: number;
  size: Size;
  spread: boolean;
  /** Pages with a bookmark: a ribbon hangs from them. */
  marked: ReadonlySet<number>;
  onPageChange: (page: number) => void;
}) {
  const { width, height } = size;
  const reducedMotion = useReducedMotion();
  const views = spread ? Math.floor(book.pages / 2) + 1 : book.pages;
  const view = spread ? Math.floor(page / 2) : page - 1;
  const leftOf = (index: number) => (spread ? index * 2 : 0);
  const rightOf = (index: number) => (spread ? index * 2 + 1 : index + 1);
  const firstPageOf = (index: number) => (spread ? Math.max(1, index * 2) : index + 1);

  /** The sheet being turned: the one between the views `sheet` and `sheet + 1`. */
  const [turn, setTurn] = useState<{ sheet: number; corner: Corner } | null>(null);
  const point = useRef<Point>({ x: width, y: height });
  const frame = useRef(0);
  const drag = useRef<{
    id: number;
    start: Point;
    moved: boolean;
    forward: boolean;
    corner: Corner;
    last: { x: number; time: number };
    speed: number;
  } | null>(null);

  const frontRef = useRef<HTMLDivElement>(null);
  const shadeRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLDivElement>(null);
  const castRef = useRef<HTMLDivElement>(null);
  const backShadeRef = useRef<HTMLDivElement>(null);

  /** Lays the sheet with its corner at `point.current`. */
  const applyFold = (corner: Corner) => {
    const front = frontRef.current;
    const shade = shadeRef.current;
    const back = backRef.current;
    const cast = castRef.current;
    const backShade = backShadeRef.current;
    if (!front || !shade || !back || !cast || !backShade) return;
    const fold = foldPage(size, corner, point.current);
    back.style.visibility = fold ? 'visible' : 'hidden';
    shade.style.visibility = fold ? 'visible' : 'hidden';
    cast.style.visibility = fold ? 'visible' : 'hidden';
    front.style.clipPath = fold ? polygonCss(fold.front) : 'none';
    if (!fold) return;
    // Shadows are strongest halfway through, when the paper stands highest.
    const height01 = Math.sin(Math.PI * Math.min(1, fold.progress));
    const reach = width * (0.08 + 0.22 * height01);
    shade.style.clipPath = polygonCss(fold.uncovered);
    shade.style.background = gradientFrom(size, fold.normal, fold.offset, [
      [`rgb(0 0 0 / ${(0.12 + 0.3 * height01).toFixed(3)})`, 0],
      ['rgb(0 0 0 / 0)', reach],
    ]);
    back.style.transform = `matrix(${fold.backMatrix.join(',')})`;
    back.style.clipPath = polygonCss(fold.back);
    cast.style.transform = back.style.transform;
    const inRoom = fold.back.map((p) => ({ x: p.x + SHADOW_ROOM, y: p.y + SHADOW_ROOM }));
    CAST_SHADOWS.forEach((distance, index) => {
      const layer = cast.children[index];
      if (layer instanceof HTMLElement) {
        layer.style.clipPath = polygonCss(growPolygon(inRoom, distance));
      }
    });
    // In the back page's own coordinates the fold is seen in a mirror.
    const mirrored = { x: -fold.normal.x, y: fold.normal.y };
    const strength = 1 - Math.max(0, fold.progress - 0.75) * 4;
    backShade.style.background = gradientFrom(size, mirrored, fold.offset - fold.normal.x * width, [
      [`rgb(0 0 0 / ${(0.22 * strength).toFixed(3)})`, 0],
      [`rgb(255 255 255 / ${(0.35 * strength).toFixed(3)})`, reach * 0.35],
      [`rgb(0 0 0 / ${(0.1 * strength).toFixed(3)})`, reach * 0.8],
      ['rgb(0 0 0 / 0)', reach * 1.6],
    ]);
  };

  useLayoutEffect(() => {
    if (turn) applyFold(turn.corner);
  });
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
    },
    [],
  );
  useEffect(() => {
    void book.prepare(page);
  }, [book, page, size]);

  const canTurn = (forward: boolean) => (forward ? view < views - 1 : view > 0);

  const begin = (forward: boolean, corner: Corner) => {
    const held = cornerPoint(size, corner);
    point.current = { x: forward ? held.x : -held.x, y: held.y };
    setTurn({ sheet: forward ? view : view - 1, corner });
  };

  /** Lets the sheet fall on one side or the other, then shows that view. */
  const settle = (sheet: number, corner: Corner, turned: boolean) => {
    const held = cornerPoint(size, corner);
    const from = point.current;
    const to = { x: turned ? -held.x : held.x, y: held.y };
    const distance = Math.abs(to.x - from.x) / (2 * width);
    const duration = Math.max(180, TURN_MS * Math.sqrt(distance));
    // The corner rises on its way, as when a hand accompanies it.
    const lift = height * 0.16 * distance * (corner === 'bottom' ? -1 : 1);
    const startedAt = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - startedAt) / duration));
      const eased = distance > 0.9 ? (1 - Math.cos(Math.PI * t)) / 2 : 1 - (1 - t) ** 3;
      point.current = {
        x: from.x + (to.x - from.x) * eased,
        y: from.y + (to.y - from.y) * eased + lift * Math.sin(Math.PI * eased),
      };
      applyFold(corner);
      if (t < 1) {
        frame.current = requestAnimationFrame(step);
        return;
      }
      const target = turned ? sheet + 1 : sheet;
      if (target !== view) onPageChange(firstPageOf(target));
      setTurn(null);
    };
    frame.current = requestAnimationFrame(step);
  };

  const turnByItself = (forward: boolean, corner: Corner = 'bottom') => {
    if (turn || !canTurn(forward)) return;
    if (reducedMotion) {
      onPageChange(firstPageOf(forward ? view + 1 : view - 1));
      return;
    }
    begin(forward, corner);
    settle(forward ? view : view - 1, corner, forward);
  };

  useImperativeHandle(ref, () => ({
    next: () => {
      turnByItself(true);
    },
    previous: () => {
      turnByItself(false);
    },
  }));

  const localPoint = (event: ReactPointerEvent<HTMLElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (turn || drag.current || event.button !== 0) return;
    const start = localPoint(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id: event.pointerId,
      start,
      moved: false,
      forward: true,
      corner: start.y < height / 2 ? 'top' : 'bottom',
      last: { x: start.x, time: event.timeStamp },
      speed: 0,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (current?.id !== event.pointerId) return;
    const here = localPoint(event);
    const dx = here.x - current.start.x;
    if (!current.moved) {
      if (reducedMotion || Math.abs(dx) < DRAG_START) return;
      current.moved = true;
      current.forward = dx < 0;
      if (!canTurn(current.forward)) {
        drag.current = null;
        return;
      }
      begin(current.forward, current.corner);
    }
    const elapsed = event.timeStamp - current.last.time;
    if (elapsed > 0) current.speed = (here.x - current.last.x) / elapsed;
    current.last = { x: here.x, time: event.timeStamp };
    // The whole turn fits between the finger and the edge of the book it moves towards.
    const bookWidth = spread ? width * 2 : width;
    const room = Math.max(
      width / 2,
      current.forward ? current.start.x : bookWidth - current.start.x,
    );
    const held = cornerPoint(size, current.corner);
    const travel = dx * ((2 * width) / room);
    const away = Math.min(Math.abs(travel) * 0.12, height * 0.1);
    const inward = current.corner === 'bottom' ? -1 : 1;
    point.current = {
      x: Math.max(-width, Math.min(width, (current.forward ? width : -width) + travel)),
      y: held.y + (here.y - current.start.y) * 0.6 + inward * away,
    };
    applyFold(current.corner);
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (current?.id !== event.pointerId) return;
    drag.current = null;
    if (!current.moved) {
      if (event.type !== 'pointerup') return;
      const across = current.start.x / (spread ? width * 2 : width);
      if (across > 0.6) turnByItself(true, current.corner);
      else if (across < 0.4) turnByItself(false, current.corner);
      return;
    }
    const progress = (width - point.current.x) / (2 * width);
    const turnedBack = current.forward ? progress : 1 - progress;
    const flick = current.forward ? current.speed < -FLICK_SPEED : current.speed > FLICK_SPEED;
    const complete = event.type === 'pointerup' && (flick || turnedBack > COMPLETE_AT);
    const turned = complete ? current.forward : !current.forward;
    settle(current.forward ? view : view - 1, current.corner, turned);
  };

  const origin = spread ? width : 0;
  const under = turn ? turn.sheet + 1 : view;
  const left = leftOf(turn ? turn.sheet : view);
  const box = { width, height };
  const readPart = view / Math.max(1, views - 1);

  return (
    <div
      className="relative touch-none select-none"
      style={{ width: spread ? width * 2 : width, height }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      data-turning={turn ? '' : undefined}
    >
      {/* The thickness of the book: pages still to read on the right, read ones on the left. */}
      <PaperEdge side="right" thickness={1 + 6 * (1 - readPart)} />
      {spread && <PaperEdge side="left" thickness={1 + 6 * readPart} />}

      {spread && (
        <div className="absolute top-0 left-0" style={box}>
          <Sheet book={book} page={left} size={size} marked={marked.has(left)} />
          <Spine side="left" />
        </div>
      )}
      <div className="absolute top-0" style={{ ...box, left: origin }}>
        <Sheet book={book} page={rightOf(under)} size={size} marked={marked.has(rightOf(under))} />
        <Spine side="right" />
      </div>

      {turn && (
        <div className="pointer-events-none absolute top-0" style={{ ...box, left: origin }}>
          <div ref={shadeRef} className="absolute inset-0" />
          <div ref={frontRef} className="absolute inset-0">
            <Sheet
              book={book}
              page={rightOf(turn.sheet)}
              size={size}
              marked={marked.has(rightOf(turn.sheet))}
            />
            <Spine side="right" />
          </div>
          <div ref={castRef} className="absolute inset-0 origin-top-left" aria-hidden>
            {CAST_SHADOWS.map((distance) => (
              <div key={distance} className="absolute bg-black/6" style={{ inset: -SHADOW_ROOM }} />
            ))}
          </div>
          <div ref={backRef} className="absolute inset-0 origin-top-left will-change-transform">
            <Sheet
              book={book}
              page={leftOf(turn.sheet + 1)}
              size={size}
              marked={marked.has(leftOf(turn.sheet + 1))}
            />
            <div ref={backShadeRef} className="absolute inset-0" />
          </div>
        </div>
      )}
    </div>
  );
}

/** One side of a sheet. Page 0 or past the end: blank paper (or nothing beyond the covers). */
function Sheet({
  book,
  page,
  size,
  marked,
}: {
  book: PdfBook;
  page: number;
  size: Size;
  marked: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const exists = page >= 1 && page <= book.pages;
  // The drawn canvas moves from one sheet to the next: a page is in a single place at a time.
  useLayoutEffect(() => {
    const element = host.current;
    if (!element || !exists) {
      element?.replaceChildren();
      return;
    }
    let current = true;
    const ready = book.peek(page);
    element.replaceChildren(...(ready ? [ready] : []));
    if (!ready) {
      book.page(page).then(
        (canvas) => {
          if (current) element.replaceChildren(canvas);
        },
        () => undefined,
      );
    }
    return () => {
      current = false;
    };
  }, [book, page, size, exists]);
  return (
    <div className="absolute inset-0 overflow-hidden bg-paper">
      <div
        ref={host}
        className="flex size-full items-center justify-center"
        {...(exists ? { role: 'img', 'aria-label': `Pagina ${String(page)}` } : {})}
      />
      {marked && (
        <span
          className="absolute top-0 right-5 h-9 w-4 bg-destructive [clip-path:polygon(0_0,100%_0,100%_100%,50%_78%,0_100%)]"
          aria-hidden
        />
      )}
    </div>
  );
}

/** The hollow near the spine, where the pages curve inwards. */
function Spine({ side }: { side: 'left' | 'right' }) {
  return (
    <div
      className={cn(
        'pointer-events-none absolute inset-y-0 w-[9%] from-black/25 via-black/5 to-transparent',
        side === 'right' ? 'left-0 bg-linear-to-r' : 'right-0 bg-linear-to-l',
      )}
      aria-hidden
    />
  );
}

function PaperEdge({ side, thickness }: { side: 'left' | 'right'; thickness: number }) {
  return (
    <div
      className="absolute inset-y-[2px] bg-[repeating-linear-gradient(90deg,var(--qg-border)_0_1px,var(--color-paper)_1px_2px)] shadow-md"
      style={{ width: thickness, [side]: -thickness }}
      aria-hidden
    />
  );
}
