import { useReducedMotion } from 'motion/react';
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
} from 'react';
import type { Point, Size } from './fold';
import { clampView, MAX_SCALE, pinchView, settleView, zoomAt, type View } from './zoom';

/** Finger travel before a touch moves the pages. */
const DRAG_START = 6;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_SCALE = 2.5;
/** Speed kept every millisecond after letting go, as in the lists of a phone. */
const GLIDE = 0.998;

export interface ZoomSurfaceHandle {
  view: () => View;
  /** Shows another place at once. */
  moveTo: (view: View) => void;
  /** The button: twice as large, or the whole page again. */
  toggleZoom: () => void;
}

type Gesture =
  | { kind: 'tap'; start: Point }
  | {
      kind: 'pan';
      start: Point;
      from: View;
      moved: boolean;
      last: { point: Point; time: number };
      speed: Point;
    }
  | { kind: 'pinch'; ids: [number, number]; start: [Point, Point]; from: View };

/**
 * Where the pages are enlarged and moved with the fingers: two fingers enlarge and move at once,
 * one finger moves, a double tap enlarges that place. Positions are written straight in the style,
 * React is told only when something stops. Touches arrive here before the pages: the ones used
 * here never reach them, so turning a page keeps working when nothing is enlarged.
 */
export function ZoomSurface({
  ref,
  room,
  content,
  start,
  scrolls,
  doubleTapAt,
  onPinch,
  onMove,
  onRest,
  children,
}: {
  ref: Ref<ZoomSurfaceHandle>;
  room: Size;
  /** Size of the pages when they are not enlarged. */
  content: Size;
  start: View;
  /** One finger moves the pages also when they are not enlarged. */
  scrolls: boolean;
  /** Whether a double tap here enlarges a whole page (elsewhere single taps mean something). */
  doubleTapAt: (point: Point) => boolean;
  onPinch?: () => void;
  /** Every movement made by the reader's hand: called for each frame. */
  onMove?: (view: View) => void;
  onRest: (view: View) => void;
  children: ReactNode;
}) {
  const reducedMotion = useReducedMotion();
  const host = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const view = useRef(start);
  const fingers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef<{ point: Point; time: number } | null>(null);
  const frame = useRef(0);
  const wheelTimer = useRef(0);

  const write = (next: View) => {
    view.current = next;
    if (layer.current) {
      layer.current.style.transform = `translate(${String(next.x)}px, ${String(next.y)}px) scale(${String(next.scale)})`;
    }
  };
  const move = (next: View) => {
    write(next);
    onMove?.(next);
  };
  /** A layer of its own only while it moves: kept, the browser would stretch it, out of focus. */
  const hold = () => {
    cancelAnimationFrame(frame.current);
    window.clearTimeout(wheelTimer.current);
    if (layer.current) layer.current.style.willChange = 'transform';
  };
  const rest = () => {
    if (layer.current) layer.current.style.willChange = '';
    onRest(view.current);
  };

  const animateTo = (to: View) => {
    hold();
    const from = view.current;
    const startedAt = performance.now();
    const step = (now: number) => {
      const t = reducedMotion ? 1 : Math.min(1, Math.max(0, (now - startedAt) / 220));
      const eased = 1 - (1 - t) ** 3;
      const between = (a: number, b: number) => a + (b - a) * eased;
      move({
        scale: between(from.scale, to.scale),
        x: between(from.x, to.x),
        y: between(from.y, to.y),
      });
      if (t < 1) frame.current = requestAnimationFrame(step);
      else rest();
    };
    frame.current = requestAnimationFrame(step);
  };

  /** The pages keep going after a quick swipe, slower and slower. */
  const glide = (speed: Point) => {
    let { x: vx, y: vy } = speed;
    let last = performance.now();
    const step = (now: number) => {
      const elapsed = Math.min(64, Math.max(0, now - last));
      last = now;
      const wanted = {
        ...view.current,
        x: view.current.x + vx * elapsed,
        y: view.current.y + vy * elapsed,
      };
      const next = clampView(wanted, content, room);
      if (next.x !== wanted.x) vx = 0;
      if (next.y !== wanted.y) vy = 0;
      vx *= GLIDE ** elapsed;
      vy *= GLIDE ** elapsed;
      move(next);
      if (Math.hypot(vx, vy) > 0.03) frame.current = requestAnimationFrame(step);
      else rest();
    };
    frame.current = requestAnimationFrame(step);
  };

  const zoomTo = (scale: number, point: Point) => {
    animateTo(clampView(zoomAt(view.current, scale, point), content, room));
  };

  useImperativeHandle(ref, () => ({
    view: () => view.current,
    moveTo: (next) => {
      hold();
      write(clampView(next, content, room));
      rest();
    },
    toggleZoom: () => {
      zoomTo(view.current.scale > 1 ? 1 : 2, { x: 0, y: 0 });
    },
  }));

  useLayoutEffect(() => {
    write(view.current);
  }, []);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      window.clearTimeout(wheelTimer.current);
    },
    [],
  );

  const pointOf = (event: { clientX: number; clientY: number }): Point => {
    const rect = host.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  };

  const startPan = (point: Point, time: number) => {
    gesture.current = {
      kind: 'pan',
      start: point,
      from: view.current,
      moved: false,
      last: { point, time },
      speed: { x: 0, y: 0 },
    };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (fingers.current.size >= 2) {
      event.stopPropagation();
      return;
    }
    const point = pointOf(event);
    fingers.current.set(event.pointerId, point);
    const [first, second] = [...fingers.current.entries()];
    if (first && second) {
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      onPinch?.();
      hold();
      lastTap.current = null;
      gesture.current = {
        kind: 'pinch',
        ids: [first[0], second[0]],
        start: [first[1], second[1]],
        from: view.current,
      };
    } else if (scrolls || view.current.scale > 1) {
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      // A finger on moving pages stops them.
      hold();
      startPan(point, event.timeStamp);
    } else {
      gesture.current = { kind: 'tap', start: point };
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!fingers.current.has(event.pointerId)) return;
    const point = pointOf(event);
    fingers.current.set(event.pointerId, point);
    const current = gesture.current;
    if (!current || current.kind === 'tap') return;
    event.stopPropagation();
    if (current.kind === 'pinch') {
      const a = fingers.current.get(current.ids[0]);
      const b = fingers.current.get(current.ids[1]);
      if (a && b) move(pinchView(current.from, current.start, [a, b]));
      return;
    }
    if (!current.moved) {
      if (Math.hypot(point.x - current.start.x, point.y - current.start.y) < DRAG_START) return;
      hold();
      current.moved = true;
      current.start = point;
      current.from = view.current;
    }
    const elapsed = event.timeStamp - current.last.time;
    if (elapsed > 0) {
      const now = {
        x: (point.x - current.last.point.x) / elapsed,
        y: (point.y - current.last.point.y) / elapsed,
      };
      current.speed = {
        x: current.speed.x * 0.4 + now.x * 0.6,
        y: current.speed.y * 0.4 + now.y * 0.6,
      };
      current.last = { point, time: event.timeStamp };
    }
    const wanted = {
      ...current.from,
      x: current.from.x + point.x - current.start.x,
      y: current.from.y + point.y - current.start.y,
    };
    move(clampView(wanted, content, room));
  };

  const onTap = (point: Point, time: number) => {
    const previous = lastTap.current;
    lastTap.current = { point, time };
    const twice =
      previous !== null &&
      time - previous.time < DOUBLE_TAP_MS &&
      Math.hypot(point.x - previous.point.x, point.y - previous.point.y) < 30;
    if (!twice) return false;
    const enlarged = view.current.scale > 1;
    if (!enlarged && !doubleTapAt(point)) return false;
    lastTap.current = null;
    zoomTo(enlarged ? 1 : DOUBLE_TAP_SCALE, point);
    return true;
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!fingers.current.delete(event.pointerId)) return;
    const point = pointOf(event);
    const current = gesture.current;
    if (!current) return;
    gesture.current = null;
    if (current.kind === 'tap') {
      const still = Math.hypot(point.x - current.start.x, point.y - current.start.y) < DRAG_START;
      if (event.type === 'pointerup' && still) onTap(point, event.timeStamp);
      return;
    }
    event.stopPropagation();
    if (current.kind === 'pinch') {
      const settled = settleView(view.current, content, room);
      animateTo(settled);
      // The finger that stays goes on moving the page.
      const [left] = [...fingers.current.values()];
      if (left && (scrolls || settled.scale > 1)) startPan(left, event.timeStamp);
      return;
    }
    if (!current.moved) {
      if (event.type !== 'pointerup' || !onTap(point, event.timeStamp)) {
        animateTo(settleView(view.current, content, room));
      }
      return;
    }
    const quick = event.timeStamp - current.last.time < 60;
    if (event.type === 'pointerup' && quick && Math.hypot(current.speed.x, current.speed.y) > 0.1) {
      glide(current.speed);
    } else rest();
  };

  // Mouse wheel and trackpad; two fingers on a trackpad arrive as a wheel with Ctrl.
  const onWheel = useEffectEvent((event: WheelEvent) => {
    const zooming = event.ctrlKey || event.metaKey;
    if (!zooming && !scrolls && view.current.scale <= 1) return;
    event.preventDefault();
    if (fingers.current.size > 0) return;
    hold();
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
    if (zooming) {
      const factor = Math.exp(-Math.max(-50, Math.min(50, event.deltaY * unit)) * 0.01);
      const scale = Math.max(1, Math.min(MAX_SCALE, view.current.scale * factor));
      move(clampView(zoomAt(view.current, scale, pointOf(event)), content, room));
    } else {
      const { scale, x, y } = view.current;
      const moved = { scale, x: x - event.deltaX * unit, y: y - event.deltaY * unit };
      move(clampView(moved, content, room));
    }
    wheelTimer.current = window.setTimeout(() => {
      write(settleView(view.current, content, room));
      rest();
    }, 160);
  });
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const listener = (event: WheelEvent) => {
      onWheel(event);
    };
    element.addEventListener('wheel', listener, { passive: false });
    return () => {
      element.removeEventListener('wheel', listener);
    };
  }, []);

  return (
    <div
      ref={host}
      data-no-pull
      className="relative size-full touch-none overflow-hidden select-none"
      onPointerDownCapture={onPointerDown}
      onPointerMoveCapture={onPointerMove}
      onPointerUpCapture={onPointerEnd}
      onPointerCancelCapture={onPointerEnd}
    >
      <div ref={layer} className="absolute top-0 left-0 size-0 origin-top-left">
        {children}
      </div>
    </div>
  );
}
