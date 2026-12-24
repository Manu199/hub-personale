import { useEffect, useRef } from 'react';
import { isSwiping } from './pager';
import { qgReplay } from './qg-motion';

/** No counting in tests, under Playwright, or with "reduce motion" on: the final value at once. */
function still(): boolean {
  return (
    import.meta.env.MODE === 'test' ||
    navigator.webdriver ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * A number that counts up to its value when it appears, and runs from the old value to the new
 * one when it changes (the dashboards' "rolling" figures). The text is written straight into the
 * element, so React does not re-render 60 times a second.
 */
export function CountUp({
  value,
  format,
  duration = 900,
}: {
  value: number;
  format: (value: number) => string;
  duration?: number;
}) {
  const element = useRef<HTMLSpanElement>(null);
  const shown = useRef<number | null>(null);
  const formatRef = useRef(format);

  useEffect(() => {
    formatRef.current = format;
  });

  useEffect(() => {
    const node = element.current;
    if (!node) return;
    const from = shown.current ?? 0;
    shown.current = value;
    // On a page opened by a swipe the figures are there from the start.
    if (from === value || still() || (from === 0 && isSwiping())) {
      node.textContent = formatRef.current(value);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - progress) ** 3;
      node.textContent = formatRef.current(from + (value - from) * eased);
      if (progress < 1) frame = requestAnimationFrame(tick);
      // Arrived: a small beat.
      else qgReplay(node, 'is-done');
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      node.textContent = formatRef.current(value);
    };
  }, [value, duration]);

  return (
    <span ref={element} className="qg-count">
      {format(value)}
    </span>
  );
}
