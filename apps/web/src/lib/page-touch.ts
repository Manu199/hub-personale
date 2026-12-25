/** Finger travel that turns a tap into something else. */
const STILL = 12;
const TAP_MS = 350;

/**
 * Calls `onTap` when the screen is tapped with two fingers. Fingers that move (enlarging a page of
 * a book, moving a chart), a third one or a long press are something else. Returns how to stop.
 */
export function listenTwoFingerTap(onTap: () => void): () => void {
  let start: { time: number; points: Map<number, { x: number; y: number }> } | null = null;

  const onStart = (event: TouchEvent) => {
    if (event.touches.length === 1) {
      start = { time: event.timeStamp, points: new Map() };
    }
    if (event.touches.length > 2) start = null;
    for (const touch of event.changedTouches) {
      start?.points.set(touch.identifier, { x: touch.clientX, y: touch.clientY });
    }
    // Both fingers at the very same moment: there was no first one.
    if (event.touches.length === 2 && event.changedTouches.length === 2) {
      start = { time: event.timeStamp, points: new Map() };
      for (const touch of event.touches) {
        start.points.set(touch.identifier, { x: touch.clientX, y: touch.clientY });
      }
    }
  };
  const onMove = (event: TouchEvent) => {
    for (const touch of event.changedTouches) {
      const from = start?.points.get(touch.identifier);
      if (from && Math.hypot(touch.clientX - from.x, touch.clientY - from.y) > STILL) start = null;
    }
  };
  const onEnd = (event: TouchEvent) => {
    if (event.touches.length > 0 || !start) return;
    const tapped = start.points.size === 2 && event.timeStamp - start.time <= TAP_MS;
    start = null;
    if (!tapped) return;
    // What is under the last finger must not be pressed too.
    if (event.cancelable) event.preventDefault();
    onTap();
  };
  const onCancel = () => {
    start = null;
  };

  const passive = { capture: true, passive: true };
  const active = { capture: true, passive: false };
  window.addEventListener('touchstart', onStart, passive);
  window.addEventListener('touchmove', onMove, passive);
  window.addEventListener('touchend', onEnd, active);
  window.addEventListener('touchcancel', onCancel, passive);
  return () => {
    window.removeEventListener('touchstart', onStart, passive);
    window.removeEventListener('touchmove', onMove, passive);
    window.removeEventListener('touchend', onEnd, active);
    window.removeEventListener('touchcancel', onCancel, passive);
  };
}

/**
 * The page itself is never enlarged on a touch screen, like an installed app (`touch-action` on
 * `<html>` in index.css). Safari also needs its own gesture refused. Books and charts have their own
 * zoom, made of pointer events: it keeps working.
 */
export function blockPageZoom() {
  document.addEventListener(
    'gesturestart',
    (event) => {
      if (window.matchMedia('(pointer: coarse)').matches) event.preventDefault();
    },
    { passive: false },
  );
}
