// Scorrimento orizzontale tra le pagine, con direzione in base alla scheda.
// Andare verso una scheda a destra: la nuova entra da destra e la vecchia scivola a sinistra.
// Tornare a sinistra: il contrario. Le sezioni del menu "Altro" entrano da destra come pagine nuove.
// Dipendenza: pnpm add motion   (import da "motion/react")
// Stili: qg-nav.css
import { useEffect, useRef, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

/** Ordine delle schede della barra in basso: adattalo alle tue route */
export const TAB_ORDER = ["/", "/diario", "/calendario", "/attivita"];

function rank(path: string) {
  const i = TAB_ORDER.findIndex((p) => (p === "/" ? path === "/" : path === p || path.startsWith(p + "/")));
  return i === -1 ? TAB_ORDER.length : i; // sezioni del menu Altro: dopo tutte le schede
}

/** 1 = avanti (entra da destra), -1 = indietro (entra da sinistra) */
export function useNavDirection(pathname: string) {
  const prev = useRef(pathname);
  const dir = useRef(1);
  if (prev.current !== pathname) {
    dir.current = Math.sign(rank(pathname) - rank(prev.current)) || 1;
    prev.current = pathname;
  }
  return dir.current;
}

const IOS_EASE = [0.32, 0.72, 0, 1] as const;

const slide = {
  enter: (d: number) => ({ x: d > 0 ? "100%" : "-30%", filter: d > 0 ? "brightness(1)" : "brightness(0.7)", zIndex: d > 0 ? 2 : 1 }),
  center: { x: "0%", filter: "brightness(1)", zIndex: 2 },
  exit: (d: number) => ({ x: d > 0 ? "-30%" : "100%", filter: d > 0 ? "brightness(0.7)" : "brightness(1)", zIndex: d > 0 ? 1 : 2 }),
};
const fade = { enter: { opacity: 0 }, center: { opacity: 1 }, exit: { opacity: 0 } };

/**
 * Avvolge le route. Con React Router:
 *   const location = useLocation();
 *   <QGPageTransition pathname={location.pathname}>
 *     <Routes location={location}>…</Routes>
 *   </QGPageTransition>
 * Il `location` passato a <Routes> fa sì che la pagina in uscita resti quella vecchia durante l'animazione.
 */
export function QGPageTransition({ pathname, children }: { pathname: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  const dir = useNavDirection(pathname);
  return (
    <div className="qg-pages">
      <AnimatePresence initial={false} custom={dir} mode="popLayout">
        <motion.main
          key={pathname}
          className="qg-page"
          custom={dir}
          variants={reduce ? fade : slide}
          initial="enter"
          animate="center"
          exit="exit"
          transition={reduce ? { duration: 0.15 } : { duration: 0.36, ease: IOS_EASE }}
        >
          {children}
        </motion.main>
      </AnimatePresence>
    </div>
  );
}

/**
 * Swipe orizzontale sulla pagina per passare alla scheda vicina.
 * Ignora i gesti che partono da elementi con data-no-swipe (caroselli, tabelle scorrevoli, grafici, editor).
 */
export function useSwipeTabs(pathname: string, navigate: (to: string) => void) {
  useEffect(() => {
    let x0: number | null = null, y0 = 0, t0 = 0;
    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      if ((e.target as Element).closest("[data-no-swipe], input, textarea, [contenteditable]")) return;
      x0 = e.clientX; y0 = e.clientY; t0 = performance.now();
    };
    const up = (e: PointerEvent) => {
      if (x0 === null) return;
      const dx = e.clientX - x0, dy = e.clientY - y0, dt = performance.now() - t0;
      x0 = null;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 2 || dt > 600) return;
      const i = rank(pathname);
      if (i >= TAB_ORDER.length) { if (dx > 0) navigate(TAB_ORDER[TAB_ORDER.length - 1]); return; }
      const j = i + (dx < 0 ? 1 : -1);
      if (j >= 0 && j < TAB_ORDER.length) navigate(TAB_ORDER[j]);
    };
    const cancel = () => { x0 = null; };
    const el = document.querySelector(".qg-pages");
    el?.addEventListener("pointerdown", down as EventListener);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    return () => {
      el?.removeEventListener("pointerdown", down as EventListener);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [pathname, navigate]);
}

/** Indicatore della scheda attiva che scivola sotto la barra in basso */
export function QGTabIndicator({ pathname }: { pathname: string }) {
  const i = rank(pathname);
  const tabs = TAB_ORDER.length + 1; // + il pulsante "Altro"
  return (
    <motion.span
      className="qg-tab-indicator"
      aria-hidden="true"
      style={{ width: `calc(${100 / tabs}% - 28px)` }}
      animate={{ x: `calc(${i * 100}% + ${i * 28}px)`, opacity: i < TAB_ORDER.length ? 1 : 0 }}
      transition={{ duration: 0.38, ease: IOS_EASE }}
    />
  );
}
