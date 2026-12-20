import { describe, expect, it } from 'vitest';
import { foldPage, type Fold, type Point } from './fold';

const SIZE = { width: 100, height: 150 };

/** Where a point of the back page lands on screen. */
function place(fold: Fold, point: Point): Point {
  const [a, b, c, d, e, f] = fold.backMatrix;
  return { x: a * point.x + c * point.y + e, y: b * point.x + d * point.y + f };
}

function area(points: Point[]): number {
  const sum = points.reduce((total, p, index) => {
    const next = points[(index + 1) % points.length] ?? p;
    return total + p.x * next.y - next.x * p.y;
  }, 0);
  return Math.abs(sum) / 2;
}

describe('page fold', () => {
  it('is flat with the corner in its place', () => {
    expect(foldPage(SIZE, 'bottom', { x: 100, y: 150 })).toBeNull();
  });

  it('ends exactly on the other side of the spine, the right way round', () => {
    const fold = foldPage(SIZE, 'bottom', { x: -100, y: 150 });
    if (!fold) throw new Error('flat');
    expect(fold.progress).toBeCloseTo(1);
    const topLeft = place(fold, { x: 0, y: 0 });
    expect(topLeft.x).toBeCloseTo(-100);
    expect(topLeft.y).toBeCloseTo(0);
    const bottomRight = place(fold, { x: 100, y: 150 });
    expect(bottomRight.x).toBeCloseTo(0);
    expect(bottomRight.y).toBeCloseTo(150);
  });

  it('carries the corner to the finger and never loses paper', () => {
    const fold = foldPage(SIZE, 'bottom', { x: 20, y: 120 });
    if (!fold) throw new Error('flat');
    // The outer bottom corner of the front is the bottom left one of the back.
    const corner = place(fold, { x: 0, y: 150 });
    expect(corner.x).toBeCloseTo(20);
    expect(corner.y).toBeCloseTo(120);
    expect(area(fold.front) + area(fold.uncovered)).toBeCloseTo(15_000);
    expect(area(fold.back)).toBeCloseTo(area(fold.uncovered));
  });

  it('keeps the page attached to the spine, however far the finger goes', () => {
    for (const point of [
      { x: -400, y: -300 },
      { x: 300, y: -200 },
      { x: 50, y: 900 },
    ]) {
      const fold = foldPage(SIZE, 'top', point);
      const corner = fold ? place(fold, { x: 0, y: 0 }) : { x: 100, y: 0 };
      expect(Math.hypot(corner.x, corner.y)).toBeLessThanOrEqual(100.001);
    }
  });
});
