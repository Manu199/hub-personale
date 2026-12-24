import type { Point, Size } from './fold';

/**
 * Where the pages are on screen while they are enlarged: a point `p` of the pages is drawn at
 * `x + scale * p.x`, `y + scale * p.y` of the room they have.
 */
export interface View {
  scale: number;
  x: number;
  y: number;
}

export interface Area extends Point, Size {}

export const MAX_SCALE = 6;
/** Room left around the pages when they are moved to the end of one side. */
export const MARGIN = 8;

function along(position: number, length: number, room: number): number {
  if (length + 2 * MARGIN <= room) return (room - length) / 2;
  return Math.min(MARGIN, Math.max(room - length - MARGIN, position));
}

/** Never past the edges; in the middle on the side where everything fits. */
export function clampView({ scale, x, y }: View, content: Size, room: Size): View {
  return {
    scale,
    x: along(x, content.width * scale, room.width),
    y: along(y, content.height * scale, room.height),
  };
}

/** Another size, with what is under `point` staying there. */
export function zoomAt(view: View, scale: number, point: Point): View {
  const ratio = scale / view.scale;
  return {
    scale,
    x: point.x - (point.x - view.x) * ratio,
    y: point.y - (point.y - view.y) * ratio,
  };
}

/** Two fingers went from `from` to `to`: what was under them follows them. */
export function pinchView(view: View, from: [Point, Point], to: [Point, Point]): View {
  const apart = ([a, b]: [Point, Point]) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  const middle = ([a, b]: [Point, Point]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const wanted = (view.scale * apart(to)) / apart(from);
  // Smaller than the whole page only a little, to feel that it ends there.
  const scale = Math.min(MAX_SCALE, wanted < 1 ? Math.max(0.7, 1 - (1 - wanted) * 0.5) : wanted);
  const start = middle(from);
  const end = middle(to);
  const zoomed = zoomAt(view, scale, start);
  return { scale, x: zoomed.x + end.x - start.x, y: zoomed.y + end.y - start.y };
}

/** What the fingers leave when they are lifted: a whole page or a legal enlargement. */
export function settleView(view: View, content: Size, room: Size): View {
  const scale = view.scale < 1.05 ? 1 : Math.min(MAX_SCALE, view.scale);
  const middle = { x: room.width / 2, y: room.height / 2 };
  return clampView(zoomAt(view, scale, middle), content, room);
}

/** The part of the pages on screen, and `extra` of a screen around it, in their coordinates. */
export function visibleArea({ scale, x, y }: View, room: Size, extra: number): Area {
  return {
    x: (-extra * room.width - x) / scale,
    y: (-extra * room.height - y) / scale,
    width: ((1 + 2 * extra) * room.width) / scale,
    height: ((1 + 2 * extra) * room.height) / scale,
  };
}
