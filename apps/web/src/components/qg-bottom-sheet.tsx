import { X } from 'lucide-react';
import {
  animate,
  AnimatePresence,
  stagger,
  useDragControls,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type PanInfo,
} from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';

/**
 * Bottom sheet from the navigation kit (brand/motion/navigation, QGBottomSheet.tsx), adapted to
 * the app: `m` components (LazyMotion), rendered in a portal (the bottom bar's backdrop blur
 * would otherwise trap a fixed element), focus kept inside while open.
 *
 * Opening: the backdrop darkens and blurs, the sheet rises with an iOS curve (0.42 s) and its
 * tiles come in one after the other. Closing (X, backdrop, Esc, dragging down past 30% or a
 * flick): it goes down faster (0.24 s). Dragging follows the finger and lightens the backdrop;
 * upwards it resists. With «riduci movimento» everything appears and disappears at once.
 */

const IOS_EASE = [0.32, 0.72, 0, 1] as const;
const FOCUSABLE =
  'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])';

export function QGBottomSheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const reduce = useReducedMotion() ?? false;
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const y = useMotionValue(0);
  const controls = useDragControls();
  const backdropOpacity = useTransform(y, (value) => {
    const height = sheetRef.current?.offsetHeight ?? 1;
    return 1 - Math.min(1, Math.max(0, value / height));
  });

  // Esc closes, Tab stays inside, the page below does not scroll, focus comes back on close.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !sheetRef.current) return;
      const items = [...sheetRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = items[0];
      const last = items.at(-1);
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus({ preventScroll: true });
    };
  }, [open, onClose]);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const height = sheetRef.current?.offsetHeight ?? 400;
    if (info.offset.y > height * 0.3 || info.velocity.y > 600) onClose();
    else void animate(y, 0, { type: 'spring', stiffness: 500, damping: 40 });
  };

  return createPortal(
    <AnimatePresence
      onExitComplete={() => {
        y.set(0);
      }}
    >
      {open && (
        <>
          <m.div
            key="qg-sheet-backdrop"
            className="qg-sheet-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: reduce ? 0 : 0.22, ease: 'easeOut' } }}
            exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.2, ease: 'easeIn' } }}
            onClick={onClose}
            aria-hidden
          >
            <m.div className="qg-sheet-backdrop-fill" style={{ opacity: backdropOpacity }} />
          </m.div>
          <m.div
            key="qg-sheet"
            ref={sheetRef}
            className="qg-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            style={{ y }}
            initial={{ y: '100%' }}
            animate={{
              y: 0,
              transition: reduce ? { duration: 0 } : { duration: 0.42, ease: IOS_EASE },
            }}
            exit={{
              y: '100%',
              transition: reduce ? { duration: 0 } : { duration: 0.24, ease: [0.4, 0, 1, 1] },
            }}
            drag="y"
            dragListener={false}
            dragControls={controls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.06, bottom: 1 }}
            onDragEnd={onDragEnd}
          >
            {/* Grab area: handle and title. Dragging starts here, so the tiles stay tappable. */}
            <div
              className="qg-sheet-grab"
              onPointerDown={(event) => {
                controls.start(event);
              }}
            >
              <div className="qg-sheet-handle" aria-hidden />
              <div className="qg-sheet-head">
                <h2>{title}</h2>
                <button
                  ref={closeRef}
                  type="button"
                  className="qg-sheet-close focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  aria-label="Chiudi"
                  onClick={onClose}
                >
                  <X aria-hidden />
                </button>
              </div>
            </div>
            {children}
            {footer && <div className="qg-sheet-foot">{footer}</div>}
          </m.div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** The sections' grid: tiles come in one after the other when the sheet opens. */
export function QGSheetGrid({ children, label }: { children: ReactNode; label: string }) {
  const reduce = useReducedMotion() ?? false;
  return (
    <m.ul
      className="qg-sheet-grid"
      aria-label={label}
      initial="hidden"
      animate="show"
      variants={{
        show: {
          transition: { delayChildren: reduce ? 0 : stagger(0.022, { startDelay: 0.07 }) },
        },
      }}
    >
      {children}
    </m.ul>
  );
}

/** One tile, a link to its section: shrinks a little under the finger, closes the sheet. */
export function QGSheetItem({
  to,
  icon,
  label,
  current,
  onSelect,
}: {
  to: string;
  icon: ReactNode;
  label: string;
  /** The section on screen: highlighted and announced. */
  current: boolean;
  /** Runs with the navigation (closes the sheet). */
  onSelect: () => void;
}) {
  const reduce = useReducedMotion() ?? false;
  return (
    <m.li
      variants={{
        hidden: reduce ? { opacity: 1 } : { opacity: 0, y: 14, scale: 0.94 },
        show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.32, ease: IOS_EASE } },
      }}
      whileTap={reduce ? {} : { scale: 0.95 }}
    >
      <Link
        to={to}
        className="qg-sheet-item w-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-current:text-primary data-current:ring-1 data-current:ring-primary"
        data-current={current || undefined}
        aria-current={current ? 'page' : undefined}
        onClick={onSelect}
      >
        <span className="qg-tile contents">{icon}</span>
        <span>{label}</span>
      </Link>
    </m.li>
  );
}
