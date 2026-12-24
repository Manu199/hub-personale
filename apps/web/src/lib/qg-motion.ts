import { flushSync } from 'react-dom';

/**
 * Helpers of the kit's second and third series (brand/motion/qg-motion-2.js and -3.js) in
 * TypeScript: only what React and CSS cannot do alone. The rest of the kit lives in components
 * (`components/qg-*.tsx`), the «Annulla» bar in `lib/undo.ts`.
 */

/** «Riduci movimento», or a unit test: results at once, nothing to wait for. */
export function motionOff(): boolean {
  return (
    import.meta.env.MODE === 'test' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Restarts a CSS animation by removing and adding back its class. */
export function qgReplay(element: Element, className: string): void {
  element.classList.remove(className);
  element.getBoundingClientRect();
  element.classList.add(className);
}

const between = (min: number, max: number) => min + Math.random() * (max - min);

function pieces(className: string, count: number, style: (index: number) => string): HTMLElement {
  const box = document.createElement('span');
  box.className = className;
  box.setAttribute('aria-hidden', 'true');
  for (let index = 0; index < count; index += 1) {
    const piece = document.createElement('i');
    piece.style.cssText = style(index);
    box.append(piece);
  }
  return box;
}

/** 19. One more step past the goal: particles around the ring and a «+N» going up. */
export function qgRingBurst(ring: HTMLElement, extra: number): void {
  if (motionOff()) return;
  const colors = ['--qg-warning', '--qg-layer-top', '--qg-success', '--qg-layer-mid'];
  const burst = pieces(
    'qg-burst',
    12,
    (index) =>
      `--a:${String(index * 30 + between(0, 12))}deg;--c:var(${colors[index % 4] ?? ''});--d:${String(-between(48, 66))}px`,
  );
  const plus = document.createElement('span');
  plus.className = 'qg-plus';
  plus.setAttribute('aria-hidden', 'true');
  plus.textContent = `+${String(extra)}`;
  ring.append(burst, plus);
  qgReplay(ring, 'is-bump');
  setTimeout(() => {
    burst.remove();
    plus.remove();
    ring.classList.remove('is-bump');
  }, 950);
}

/** 31. Confetti in the logo's colours from the middle of an element. Only for goals reached. */
export function qgConfetti(from: Element, count = 60): void {
  if (motionOff()) return;
  const box = from.getBoundingClientRect();
  const x = String(box.left + box.width / 2);
  const y = String(box.top + box.height / 2);
  const colors = [
    '--qg-layer-top',
    '--qg-layer-mid',
    '--qg-layer-bot',
    '--qg-warning',
    '--qg-success',
  ];
  const confetti = pieces(
    'qg-confetti',
    count,
    (index) =>
      `--c:var(${colors[index % colors.length] ?? ''});--x0:${x}px;--y0:${y}px;` +
      `--dx:${String(between(-180, 180))}px;--up:${String(between(80, 240))}px;` +
      `--down:${String(between(260, 540))}px;--r:${String(between(-540, 540))}deg;` +
      `--t:${String(between(1.3, 2.2))}s`,
  );
  document.body.append(confetti);
  setTimeout(() => {
    confetti.remove();
  }, 2400);
}

/**
 * 21. Changes the theme with a circle that opens from the touched point (View Transitions; where
 * they are missing the change is immediate). `apply` sets the React state that holds the theme.
 */
export function qgThemeReveal(apply: () => void, at?: { clientX: number; clientY: number }): void {
  if (typeof document.startViewTransition !== 'function' || motionOff()) {
    apply();
    return;
  }
  // A click from the keyboard has no position (0, 0): open from the top, in the middle.
  const touched = at !== undefined && at.clientX > 0;
  const x = touched ? at.clientX : window.innerWidth / 2;
  const y = touched ? at.clientY : 0;
  const radius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  );
  const root = document.documentElement.style;
  root.setProperty('--qg-vt-x', `${String(x)}px`);
  root.setProperty('--qg-vt-y', `${String(y)}px`);
  root.setProperty('--qg-vt-r', `${String(radius)}px`);
  document.documentElement.classList.add('qg-revealing');
  void document
    .startViewTransition(() => {
      flushSync(apply);
    })
    .finished.finally(() => {
      document.documentElement.classList.remove('qg-revealing');
    });
}

/**
 * Opens a page while `element` (a cover) travels to its place there, marked `.qg-carried`. Only
 * the element touched is marked: the same cover may be on the page twice. False when the browser
 * or «riduci movimento» does not allow it: open the page the usual way.
 */
export function qgCarryAlong(element: HTMLElement | null, open: () => Promise<void>): boolean {
  if (!element || typeof document.startViewTransition !== 'function' || motionOff()) return false;
  element.classList.add('qg-carried');
  const transition = document.startViewTransition(async () => {
    element.classList.remove('qg-carried');
    await open();
  });
  // Skipped (the page was hidden, another one started): the new page is there anyway.
  transition.ready.catch(() => undefined);
  return true;
}
