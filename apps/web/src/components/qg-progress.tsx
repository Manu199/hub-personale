import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { qgReplay, qgRingBurst } from '@/lib/qg-motion';
import { cn } from '@/lib/utils';

/**
 * 19. Progress ring of a habit (kit, second series): it fills up, turns green at the goal and past
 * it stays «superato» (golden outer ring counting the extra, a trail going around). All of that
 * depends on the data alone, so a reload shows the same.
 *
 * `taps` counts the user's own touches: only a touch makes the ring bounce or burst with «+N»,
 * never the arrival of the data.
 */
export function QGRing({
  done,
  goal,
  taps = 0,
  size = 72,
  className,
  children,
}: {
  done: number;
  goal: number;
  taps?: number;
  size?: number;
  className?: string;
  /** What is written inside; decorative, name the ring outside. */
  children: ReactNode;
}) {
  const ring = useRef<HTMLSpanElement>(null);
  const seen = useRef({ done, taps });
  useEffect(() => {
    const before = seen.current;
    if (taps === before.taps) {
      seen.current = { done, taps };
      return;
    }
    // Touched, but the new count has not arrived yet.
    if (done === before.done) return;
    seen.current = { done, taps };
    if (done < before.done || !ring.current) return;
    if (done > goal) qgRingBurst(ring.current, done - goal);
    else if (done === goal) qgReplay(ring.current, 'is-bump');
  }, [done, goal, taps]);

  const part = (value: number) => Math.min(Math.max(value, 0), 1) * 100;
  return (
    <span
      ref={ring}
      className={cn(
        'qg-ring',
        done > goal && 'is-over',
        done === goal && goal > 0 && 'is-complete',
        className,
      )}
      style={
        {
          width: size,
          height: size,
          '--v': goal > 0 ? part(done / goal) : 0,
          '--o': goal > 0 ? part((done - goal) / goal) : 0,
        } as CSSProperties
      }
    >
      <svg viewBox="0 0 72 72" aria-hidden>
        <circle className="qg-ring-track" cx="36" cy="36" r="30" pathLength="100" />
        <circle className="qg-ring-bar" cx="36" cy="36" r="30" pathLength="100" />
        <circle className="qg-ring-over" cx="36" cy="36" r="35" pathLength="100" />
      </svg>
      <span className="qg-ring-label">{children}</span>
    </span>
  );
}

/** 29. The flame of a streak: it flickers while the streak is alive, grey and still at zero. */
export function QGFlame({ alive, className }: { alive: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 34 42"
      className={cn('qg-flame h-5 w-4 shrink-0', !alive && 'is-out', className)}
      aria-hidden
    >
      <path
        className="f-out"
        d="M17 2c2 7 11 11 11 22a11 11 0 01-22 0c0-6 3-9 5-12 0 4 2 6 4 6-2-6 0-11 2-16z"
      />
      <path
        className="f-in"
        d="M17 22c1 3 5 5 5 10a5 5 0 01-10 0c0-3 2-5 3-7 0 2 1 3 2 3-1-2-1-4 0-6z"
      />
    </svg>
  );
}
