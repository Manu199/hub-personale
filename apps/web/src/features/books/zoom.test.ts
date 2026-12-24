import { describe, expect, it } from 'vitest';
import type { Point } from './fold';
import {
  clampView,
  MAX_SCALE,
  pinchView,
  settleView,
  visibleArea,
  zoomAt,
  type View,
} from './zoom';

const ROOM = { width: 400, height: 600 };
const PAGE = { width: 360, height: 500 };
const WHOLE = clampView({ scale: 1, x: 0, y: 0 }, PAGE, ROOM);

/** The point of the page under a point of the screen. */
const under = (view: View, point: Point) => ({
  x: (point.x - view.x) / view.scale,
  y: (point.y - view.y) / view.scale,
});

describe('zoom of the pages', () => {
  it('keeps a page that fits in the middle', () => {
    expect(WHOLE).toEqual({ scale: 1, x: 20, y: 50 });
  });

  it('keeps under the fingers what was there, however they move', () => {
    const from: [Point, Point] = [
      { x: 100, y: 200 },
      { x: 200, y: 200 },
    ];
    const to: [Point, Point] = [
      { x: 60, y: 260 },
      { x: 310, y: 260 },
    ];
    const view = pinchView(WHOLE, from, to);
    expect(view.scale).toBeCloseTo(2.5);
    const before = under(WHOLE, { x: 150, y: 200 });
    const after = under(view, { x: 185, y: 260 });
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('stops at the largest size and goes back to the whole page', () => {
    const wide = pinchView(
      WHOLE,
      [
        { x: 190, y: 300 },
        { x: 210, y: 300 },
      ],
      [
        { x: 0, y: 300 },
        { x: 400, y: 300 },
      ],
    );
    expect(wide.scale).toBe(MAX_SCALE);
    const closed = pinchView(
      WHOLE,
      [
        { x: 0, y: 300 },
        { x: 400, y: 300 },
      ],
      [
        { x: 190, y: 300 },
        { x: 210, y: 300 },
      ],
    );
    expect(closed.scale).toBeLessThan(1);
    expect(settleView(closed, PAGE, ROOM)).toEqual(WHOLE);
  });

  it('never leaves an empty screen beside an enlarged page', () => {
    const lost = settleView({ scale: 3, x: 900, y: -5000 }, PAGE, ROOM);
    expect(lost).toEqual({ scale: 3, x: 8, y: 600 - 1500 - 8 });
  });

  it('knows which part of the page is on screen', () => {
    const view = zoomAt({ scale: 1, x: 0, y: 0 }, 2, { x: 0, y: 0 });
    expect(visibleArea({ ...view, x: -100, y: -40 }, ROOM, 0)).toEqual({
      x: 50,
      y: 20,
      width: 200,
      height: 300,
    });
  });
});
