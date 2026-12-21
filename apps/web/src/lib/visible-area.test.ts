import { describe, expect, it } from 'vitest';
import { visibleArea } from './visible-area';

describe('visibleArea', () => {
  it('gives the part of the screen above the keyboard', () => {
    expect(visibleArea({ height: 480.4, offsetTop: 30, scale: 1 }, 874)).toEqual({
      top: 30,
      height: 480,
    });
  });

  it('is null without a keyboard and during a pinch zoom', () => {
    expect(visibleArea({ height: 850, offsetTop: 0, scale: 1 }, 874)).toBeNull();
    expect(visibleArea({ height: 437, offsetTop: 100, scale: 2 }, 874)).toBeNull();
  });
});
