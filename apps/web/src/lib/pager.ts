/**
 * Two pages side by side, moved by hand (a finger) or by a short animation. The right-hand page
 * slides over the left-hand one, which follows more slowly and darkens, like iOS.
 *
 * Styles are written directly and the animations run on the compositor (`element.animate`):
 * React mounting a page or drawing its data never costs a frame of the movement.
 */
export interface Layers {
  left: HTMLElement | null;
  right: HTMLElement | null;
}

export interface Swipe {
  /** `back`: taken back, waiting for the router to return to the page still on screen. */
  phase: 'drag' | 'commit' | 'cancel' | 'back';
  direction: 1 | -1;
  /** Address the swipe started from. */
  from: string;
  fromRank: number;
  toRank: number;
  startX: number;
  /** Position of the right-hand page, see `Pager.place`. */
  p: number;
  /** The new page is mounted. */
  arrived: boolean;
  /** Finger speed, px per ms, positive to the right. */
  speed: number;
  last: { x: number; time: number };
  duration: number;
}

/** The swipe between tabs going on now, from its first movement until its pages are at rest. */
export const heldSwipe: { current: Swipe | null } = { current: null };

/**
 * A page opened by a swipe is seen as already there, next to the other: no loading bar, no
 * entrance, no figures rolling up.
 */
export function isSwiping(): boolean {
  return heldSwipe.current !== null;
}

const PARALLAX = 30;
const SHADE = 0.3;
export const IOS_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

const leftAt = (p: number) => `translate3d(${String((p - 1) * PARALLAX)}%, 0, 0)`;
const rightAt = (p: number) => `translate3d(${String(p * 100)}%, 0, 0)`;
const shadeAt = (p: number) => String((1 - p) * SHADE);

export class Pager {
  private shade: HTMLElement | null = null;
  private layers: Layers = { left: null, right: null };
  private running: Animation[] = [];

  attachShade(shade: HTMLElement | null): void {
    this.shade = shade;
  }

  /** Which pages move; a page not mounted yet is null. */
  setLayers(layers: Layers): void {
    this.layers = layers;
    if (layers.left) layers.left.style.zIndex = '1';
    if (layers.right) layers.right.style.zIndex = '3';
  }

  /** `p`: where the right-hand page is, from 0 (covers the screen) to 1 (out on the right). */
  place(p: number): void {
    this.stop();
    if (this.layers.left) this.layers.left.style.transform = leftAt(p);
    if (this.layers.right) this.layers.right.style.transform = rightAt(p);
    if (this.shade) this.shade.style.opacity = shadeAt(p);
  }

  /** Moves from one position to another, then calls `done` (not when something interrupts it). */
  slide(from: number, to: number, duration: number, done: () => void): void {
    const { left, right } = this.layers;
    const lead = right ?? left;
    // The final position is written first: the animations only cover it while they run.
    this.place(to);
    if (!lead || typeof lead.animate !== 'function') {
      done();
      return;
    }
    const timing = { duration, easing: IOS_EASE };
    const add = (element: HTMLElement | null, keyframes: Keyframe[]) => {
      if (element) this.running.push(element.animate(keyframes, timing));
    };
    add(left, [{ transform: leftAt(from) }, { transform: leftAt(to) }]);
    add(right, [{ transform: rightAt(from) }, { transform: rightAt(to) }]);
    add(this.shade, [{ opacity: shadeAt(from) }, { opacity: shadeAt(to) }]);
    const [first] = this.running;
    if (first) first.onfinish = done;
  }

  stop(): void {
    for (const animation of this.running.splice(0)) animation.cancel();
  }

  /** Back to a single still page. */
  reset(): void {
    this.stop();
    for (const element of [this.layers.left, this.layers.right]) {
      element?.style.removeProperty('transform');
      element?.style.removeProperty('z-index');
    }
    this.layers = { left: null, right: null };
    if (this.shade) this.shade.style.opacity = '0';
  }
}
