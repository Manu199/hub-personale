/**
 * Geometry of a page being turned, like a sheet of paper held by a corner. The page is the
 * rectangle 0…width × 0…height with the spine on the left (x = 0); its outer corner is carried to
 * `point`, and the paper folds along the perpendicular bisector of the two. At `point` = corner
 * the page lies flat; at x = −width it is completely turned over, on the other side of the spine.
 */

export interface Point {
  x: number;
  y: number;
}
export type Corner = 'top' | 'bottom';
export interface Size {
  width: number;
  height: number;
}

export interface Fold {
  /** Part of the front still lying flat. */
  front: Point[];
  /** Part of the next page uncovered by the fold. */
  uncovered: Point[];
  /** The lifted part seen from behind, in the coordinates of the back page. */
  back: Point[];
  /** CSS matrix that lays the back page where the folded paper is. */
  backMatrix: [number, number, number, number, number, number];
  /** Unit vector across the fold, towards the lifted corner. */
  normal: Point;
  /** Distance of the fold from the origin, along `normal`. */
  offset: number;
  /** 0 = flat, 1 = turned over. */
  progress: number;
}

export function cornerPoint(size: Size, corner: Corner): Point {
  return { x: size.width, y: corner === 'top' ? 0 : size.height };
}

/** Moves `point` inside the circle: paper neither stretches nor leaves the spine. */
function within(point: Point, center: Point, radius: number): Point {
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= radius) return point;
  return { x: center.x + (dx / distance) * radius, y: center.y + (dy / distance) * radius };
}

/** Part of a convex polygon where `side` is not negative (Sutherland–Hodgman, one edge). */
function clip(polygon: Point[], side: (point: Point) => number): Point[] {
  return polygon.flatMap((current, index) => {
    const next = polygon[(index + 1) % polygon.length] ?? current;
    const a = side(current);
    const b = side(next);
    const result = a >= 0 ? [current] : [];
    if ((a > 0 && b < 0) || (a < 0 && b > 0)) {
      const t = a / (a - b);
      result.push({
        x: current.x + (next.x - current.x) * t,
        y: current.y + (next.y - current.y) * t,
      });
    }
    return result;
  });
}

/** The fold with the corner at `point`, or null when the page lies flat. */
export function foldPage(size: Size, corner: Corner, point: Point): Fold | null {
  const { width, height } = size;
  const held = cornerPoint(size, corner);
  // The corner can go as far as the spine lets it: measured from both ends of the spine.
  let target = within(point, { x: 0, y: held.y }, width);
  target = within(target, { x: 0, y: height - held.y }, Math.hypot(width, height));

  const distance = Math.hypot(held.x - target.x, held.y - target.y);
  if (distance < 0.5) return null;
  const normal = { x: (held.x - target.x) / distance, y: (held.y - target.y) / distance };
  const offset = ((held.x + target.x) / 2) * normal.x + ((held.y + target.y) / 2) * normal.y;
  const side = (p: Point) => p.x * normal.x + p.y * normal.y - offset;

  const page = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
  const uncovered = clip(page, side);
  // Back coordinates are the front ones seen in a mirror; the fold mirrors them once more, so
  // the text on the back reads the right way round.
  const { x: nx, y: ny } = normal;
  const reach = nx * width - offset;
  return {
    front: clip(page, (p) => -side(p)),
    uncovered,
    back: uncovered.map((p) => ({ x: width - p.x, y: p.y })),
    backMatrix: [
      2 * nx * nx - 1,
      2 * nx * ny,
      -2 * nx * ny,
      1 - 2 * ny * ny,
      width - 2 * nx * reach,
      -2 * ny * reach,
    ],
    normal,
    offset,
    progress: (width - target.x) / (2 * width),
  };
}

/** The polygon with every corner moved `distance` away from its centre. */
export function growPolygon(points: Point[], distance: number): Point[] {
  const center = {
    x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
    y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
  };
  return points.map((p) => {
    const length = Math.hypot(p.x - center.x, p.y - center.y) || 1;
    return {
      x: p.x + ((p.x - center.x) / length) * distance,
      y: p.y + ((p.y - center.y) / length) * distance,
    };
  });
}

export function polygonCss(points: Point[]): string {
  if (points.length < 3) return 'polygon(0 0, 0 0, 0 0)';
  return `polygon(${points.map((p) => `${p.x.toFixed(2)}px ${p.y.toFixed(2)}px`).join(', ')})`;
}

/**
 * A CSS gradient over the page box that runs along `direction` (unit vector), with the stops
 * given in pixels from the line `point · direction = offset`.
 */
export function gradientFrom(
  size: Size,
  direction: Point,
  offset: number,
  stops: [color: string, distance: number][],
): string {
  // CSS measures the stops from the corner the gradient starts at; 0deg points up.
  const length = Math.abs(size.width * direction.x) + Math.abs(size.height * direction.y);
  const center = (size.width / 2) * direction.x + (size.height / 2) * direction.y;
  const start = length / 2 + offset - center;
  const angle = (Math.atan2(direction.x, -direction.y) * 180) / Math.PI;
  const list = stops.map(([color, distance]) => `${color} ${(start + distance).toFixed(1)}px`);
  return `linear-gradient(${angle.toFixed(2)}deg, ${list.join(', ')})`;
}
