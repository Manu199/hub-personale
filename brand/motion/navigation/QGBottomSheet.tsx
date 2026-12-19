// Menu a comparsa dal basso ("Altre sezioni") con animazioni di apertura/chiusura
// e trascinamento verso il basso per chiudere.
// Dipendenza: pnpm add motion   (import da "motion/react")
// Stili: qg-nav.css
import { useEffect, useRef, type ReactNode } from "react";
import {
  AnimatePresence,
  motion,
  animate,
  useDragControls,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type PanInfo,
} from "motion/react";

const IOS_EASE = [0.32, 0.72, 0, 1] as const;

type SheetProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
};

export function QGBottomSheet({ open, onClose, title, children, footer }: SheetProps) {
  const reduce = useReducedMotion();
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const y = useMotionValue(0);
  const controls = useDragControls();
  // Lo sfondo si schiarisce mentre trascini il menu verso il basso
  const backdropOpacity = useTransform(y, (v) => {
    const h = sheetRef.current?.offsetHeight || 1;
    return 1 - Math.min(1, Math.max(0, v / h));
  });

  // Esc per chiudere, scroll della pagina bloccato, focus gestito
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.({ preventScroll: true });
    };
  }, [open, onClose]);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const h = sheetRef.current?.offsetHeight ?? 400;
    if (info.offset.y > h * 0.3 || info.velocity.y > 600) onClose();
    else animate(y, 0, { type: "spring", stiffness: 500, damping: 40 });
  };

  return (
    <AnimatePresence onExitComplete={() => y.set(0)}>
      {open && (
        <>
          <motion.div
            key="qg-sheet-backdrop"
            className="qg-sheet-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: reduce ? 0 : 0.22, ease: "easeOut" } }}
            exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.2, ease: "easeIn" } }}
            onClick={onClose}
          >
            <motion.div className="qg-sheet-backdrop-fill" style={{ opacity: backdropOpacity }} />
          </motion.div>

          <motion.div
            key="qg-sheet"
            ref={sheetRef}
            className="qg-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            style={{ y }}
            initial={{ y: "100%" }}
            animate={{ y: 0, transition: reduce ? { duration: 0 } : { duration: 0.42, ease: IOS_EASE } }}
            exit={{ y: "100%", transition: reduce ? { duration: 0 } : { duration: 0.24, ease: [0.4, 0, 1, 1] } }}
            drag="y"
            dragListener={false}
            dragControls={controls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.06, bottom: 1 }}
            onDragEnd={onDragEnd}
          >
            {/* Zona di presa: maniglia + titolo. Il trascinamento parte da qui */}
            <div className="qg-sheet-grab" onPointerDown={(e) => controls.start(e)}>
              <div className="qg-sheet-handle" aria-hidden="true" />
              <div className="qg-sheet-head">
                <h2>{title}</h2>
                <button ref={closeRef} className="qg-sheet-close" aria-label="Chiudi" onClick={onClose}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
              </div>
            </div>
            {children}
            {footer && <div className="qg-sheet-foot">{footer}</div>}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

/** Griglia delle sezioni: le caselle entrano a cascata all'apertura */
export function QGSheetGrid({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className="qg-sheet-grid"
      initial="hidden"
      animate="show"
      variants={{ show: { transition: { staggerChildren: reduce ? 0 : 0.022, delayChildren: reduce ? 0 : 0.07 } } }}
    >
      {children}
    </motion.div>
  );
}

export function QGSheetItem({ icon, label, onSelect }: { icon: ReactNode; label: string; onSelect: () => void }) {
  const reduce = useReducedMotion();
  return (
    <motion.button
      className="qg-sheet-item"
      variants={{
        hidden: reduce ? { opacity: 1 } : { opacity: 0, y: 14, scale: 0.94 },
        show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.32, ease: IOS_EASE } },
      }}
      whileTap={reduce ? undefined : { scale: 0.95 }}
      onClick={onSelect}
    >
      {icon}
      <span>{label}</span>
    </motion.button>
  );
}

/* Esempio d'uso:
const [open, setOpen] = useState(false);
const navigate = useNavigate();
<QGBottomSheet open={open} onClose={() => setOpen(false)} title="Altre sezioni" footer={<ThemeSwitch />}>
  <QGSheetGrid>
    {sections.map((s) => (
      <QGSheetItem key={s.path} icon={s.icon} label={s.label}
        onSelect={() => { setOpen(false); navigate(s.path); }} />
    ))}
  </QGSheetGrid>
</QGBottomSheet>
*/
