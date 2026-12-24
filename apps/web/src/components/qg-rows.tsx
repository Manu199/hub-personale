import { useEffect, useRef, useState, type ReactNode } from 'react';
import { dragEnded } from '@/lib/drag';
import { motionOff } from '@/lib/qg-motion';
import { gestureLock, lockGestures } from '@/lib/tabs';
import { cn } from '@/lib/utils';

/** A row that folds away (deleted, archived, completed) and unfolds when it is taken back. */
export function QGCollapse({
  closed,
  as: Tag = 'div',
  className,
  children,
}: {
  closed: boolean;
  as?: 'div' | 'li';
  /** Of the row inside. */
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tag className={cn('qg-collapse', closed && 'is-collapsed')} inert={closed}>
      <div className={className}>{children}</div>
    </Tag>
  );
}

/** Part of the row to travel before the release does something. */
const THRESHOLD = 0.4;
const LEAVE_MS = 280;

/**
 * 15. Swipe a row to the left to put it away (kit, second series). Fingers only: with a mouse and
 * a keyboard the same action needs a button elsewhere. The swipe between the tabs leaves this
 * direction to the row (`data-swipe-left`, see lib/page-transition.tsx).
 *
 * `onAction` returns a promise: if it fails the row comes back.
 */
export function QGSwipeRow({
  label,
  icon,
  tone = 'primary',
  onAction,
  children,
}: {
  label: string;
  icon: ReactNode;
  tone?: 'primary' | 'danger';
  onAction: () => Promise<unknown>;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const act = useRef(onAction);
  useEffect(() => {
    act.current = onAction;
  });
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    let start: { x: number; y: number; id: number } | null = null;
    let held = false;
    let dx = 0;
    let settling: ReturnType<typeof setTimeout> | undefined;

    const place = (value: number) => {
      dx = value;
      row.current?.style.setProperty('--dx', `${String(value)}px`);
    };
    const settle = () => {
      place(0);
      settling = setTimeout(() => {
        element.classList.remove('is-moving');
      }, 300);
    };
    const down = (event: PointerEvent) => {
      start = null;
      if (event.pointerType === 'mouse' || !event.isPrimary) return;
      // The edge belongs to Safari's forward gesture.
      if (event.clientX > window.innerWidth - 24) return;
      start = { x: event.clientX, y: event.clientY, id: event.pointerId };
    };
    const move = (event: PointerEvent) => {
      if (event.pointerId !== start?.id) return;
      const x = event.clientX - start.x;
      const y = event.clientY - start.y;
      if (!held) {
        if (Math.abs(x) < 10 && Math.abs(y) < 10) return;
        // Up and down is the page's, to the right the previous tab's.
        if (x > 0 || Math.abs(x) < Math.abs(y) * 1.5 || gestureLock.current) {
          start = null;
          return;
        }
        held = true;
        lockGestures(true);
        clearTimeout(settling);
        element.classList.add('is-moving', 'is-dragging');
      }
      place(Math.min(0, x));
      element.classList.toggle('is-armed', -dx > element.offsetWidth * THRESHOLD);
    };
    const end = (event: PointerEvent) => {
      if (event.pointerId !== start?.id) return;
      start = null;
      if (!held) return;
      held = false;
      // Gestures come back, and the click of the release does not open the row.
      dragEnded();
      element.classList.remove('is-dragging', 'is-armed');
      if (event.type !== 'pointerup' || -dx <= element.offsetWidth * THRESHOLD) {
        settle();
        return;
      }
      place(-element.offsetWidth);
      settling = setTimeout(
        () => {
          setGone(true);
          act.current().catch(() => {
            setGone(false);
            settle();
          });
        },
        motionOff() ? 0 : LEAVE_MS,
      );
    };
    const hold = (event: TouchEvent) => {
      if (held && event.cancelable) event.preventDefault();
    };
    element.addEventListener('pointerdown', down);
    element.addEventListener('touchmove', hold, { passive: false });
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => {
      clearTimeout(settling);
      if (held) lockGestures(false);
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('touchmove', hold);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, []);

  return (
    <QGCollapse closed={gone}>
      <div ref={box} className="qg-swipe rounded-xl" data-swipe-left>
        {/* Only seen while the row moves; the same action has its button for everyone. */}
        <div
          className={cn(
            'qg-swipe-action rounded-xl text-sm',
            tone === 'danger' && 'bg-destructive text-status-foreground',
          )}
          aria-hidden
        >
          {icon}
          {label}
        </div>
        <div ref={row} className="qg-swipe-row rounded-xl">
          {children}
        </div>
      </div>
    </QGCollapse>
  );
}
