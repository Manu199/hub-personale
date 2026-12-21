import * as m from 'motion/react-m';
import { useEffect, useRef } from 'react';
import { cn } from './utils';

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
    if (from === value || still()) {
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
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      node.textContent = formatRef.current(value);
    };
  }, [value, duration]);

  return <span ref={element}>{format(value)}</span>;
}

/** A ring that fills up to `fraction` (0–1) when it appears, like a gauge. */
export function ProgressRing({
  fraction,
  size = 44,
  className,
  children,
}: {
  fraction: number;
  size?: number;
  className?: string;
  children?: React.ReactNode;
}) {
  const clamped = Math.max(0, Math.min(1, fraction));
  return (
    <span
      className={cn('relative inline-grid shrink-0 place-items-center', className)}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 44 44" className="absolute inset-0 size-full -rotate-90" aria-hidden>
        <circle cx="22" cy="22" r="19" fill="none" strokeWidth="4" className="stroke-muted" />
        {clamped > 0 && (
          <m.circle
            cx="22"
            cy="22"
            r="19"
            fill="none"
            strokeWidth="4"
            strokeLinecap="round"
            className="stroke-primary"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: clamped }}
            transition={{ duration: still() ? 0 : 1, ease: [0.22, 1, 0.36, 1], delay: 0.2 }}
          />
        )}
      </svg>
      {children}
    </span>
  );
}
