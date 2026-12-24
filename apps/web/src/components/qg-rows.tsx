import { Trash2 } from 'lucide-react';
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
 * `onAction` returns a promise: the row comes back if it fails or resolves to true («Annulla», see
 * `deleteWithUndo`).
 */
export function QGSwipeRow({
  label,
  icon,
  tone = 'primary',
  flat = false,
  className,
  onAction,
  children,
}: {
  label: string;
  icon: ReactNode;
  tone?: 'primary' | 'danger';
  /** A row of a list inside one box, not a card of its own. */
  flat?: boolean;
  /** Of the row inside. */
  className?: string | undefined;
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
      // Fields, and what scrolls sideways on its own (a year of squares).
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[data-no-swipe], input, textarea, select')) return;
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
          const back = () => {
            setGone(false);
            settle();
          };
          act.current().then((stays) => {
            if (stays === true) back();
          }, back);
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
      <div
        ref={box}
        className={cn('qg-swipe', flat ? 'is-flat rounded-none' : 'rounded-xl')}
        data-swipe-left
      >
        {/* Only seen while the row moves; the same action has its button for everyone. */}
        <div
          className={cn(
            'qg-swipe-action rounded-[inherit] text-sm',
            tone === 'danger' && 'bg-destructive text-status-foreground',
          )}
          aria-hidden
        >
          {icon}
          {label}
        </div>
        <div ref={row} className={cn('qg-swipe-row rounded-[inherit]', className)}>
          {children}
        </div>
      </div>
    </QGCollapse>
  );
}

/** The swipe to the left that deletes; `onDelete` is usually `deleteWithUndo`. */
export function QGDeleteRow({
  label = 'Elimina',
  onDelete,
  ...row
}: {
  label?: string;
  onDelete: () => Promise<unknown>;
  flat?: boolean;
  className?: string | undefined;
  children: ReactNode;
}) {
  return (
    <QGSwipeRow
      label={label}
      icon={<Trash2 className="size-5" aria-hidden />}
      tone="danger"
      onAction={onDelete}
      {...row}
    />
  );
}
