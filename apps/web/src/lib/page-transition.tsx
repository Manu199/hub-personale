import { AnimatePresence, useIsPresent, useReducedMotion, type Variants } from 'motion/react';
import * as m from 'motion/react-m';
import { useRef, type ReactNode } from 'react';
import { currentPage, tabRank, useIsMobile, useTabOrder } from './tabs';
import { useOutlet } from 'react-router';

/**
 * Moving between pages, from the navigation kit (brand/motion/navigation, QGPageTransition.tsx),
 * adapted to the data router: the leaving page keeps its own content because the outlet element
 * is captured when it renders (`useOutlet`), so there is no `<Routes location>` to pass.
 *
 * On phones the direction follows the tab order: towards a tab on the right the new page comes
 * in from the right and the old one slides left, darkening; back to the left, the opposite. The
 * sections of «Altro» count as after every tab. From `md` up (sidebar, no tab bar) pages just
 * rise and fade in. With «riduci movimento» everything is a short fade.
 *
 * Every page scrolls inside its own `.qg-page`, not the body, so the leaving page does not jump.
 */

/** 1 = forwards (comes in from the right), -1 = backwards (comes in from the left). */
function useNavDirection(pathname: string): number {
  const previous = useRef(pathname);
  const direction = useRef(1);
  // Computed during render on purpose: the entering and leaving pages need the same value.
  // eslint-disable-next-line react-hooks/refs
  if (previous.current !== pathname) {
    // eslint-disable-next-line react-hooks/refs
    direction.current = Math.sign(tabRank(pathname) - tabRank(previous.current)) || 1;
    // eslint-disable-next-line react-hooks/refs
    previous.current = pathname;
  }
  // eslint-disable-next-line react-hooks/refs
  return direction.current;
}

const IOS_EASE = [0.32, 0.72, 0, 1] as const;

const slide: Variants = {
  enter: (direction: number) => ({
    x: direction > 0 ? '100%' : '-30%',
    filter: direction > 0 ? 'brightness(1)' : 'brightness(0.7)',
    zIndex: direction > 0 ? 2 : 1,
  }),
  center: { x: '0%', filter: 'brightness(1)', zIndex: 2 },
  exit: (direction: number) => ({
    x: direction > 0 ? '-30%' : '100%',
    filter: direction > 0 ? 'brightness(0.7)' : 'brightness(1)',
    zIndex: direction > 0 ? 1 : 2,
  }),
};
const rise: Variants = {
  enter: { opacity: 0, y: 16 },
  center: { opacity: 1, y: 0, zIndex: 2 },
  exit: { opacity: 0, zIndex: 1 },
};
const fade: Variants = {
  enter: { opacity: 0 },
  center: { opacity: 1 },
  // With reduced motion the old page goes at once: nothing moves, the new one just fades in.
  exit: { opacity: 0, transition: { duration: 0 } },
};

/**
 * The pages container. `pageKey` decides when a new page comes in (one per section, plus the
 * reload counter); `pathname` gives the direction. `renderPage` wraps the outlet (padding etc.).
 */
export function QGPageTransition({
  pageKey,
  pathname,
  renderPage,
}: {
  pageKey: string;
  pathname: string;
  /** `leaving`: the page is going away (kept out of focus and of the accessibility tree). */
  renderPage: (outlet: ReactNode, leaving: boolean) => ReactNode;
}) {
  const reduce = useReducedMotion() ?? false;
  const mobile = useIsMobile();
  const direction = useNavDirection(pathname);
  const outlet = useOutlet();
  return (
    <div className="qg-pages">
      <AnimatePresence initial={false} custom={direction} mode="popLayout">
        <m.div
          key={pageKey}
          ref={(node: HTMLDivElement | null) => {
            if (node) currentPage.current = node;
          }}
          className="qg-page"
          custom={direction}
          variants={reduce ? fade : mobile ? slide : rise}
          initial="enter"
          animate="center"
          exit="exit"
          transition={
            reduce
              ? { duration: 0.15 }
              : mobile
                ? { duration: 0.36, ease: IOS_EASE }
                : { duration: 0.3, ease: [0.22, 1, 0.36, 1] }
          }
        >
          <PageContent outlet={outlet} renderPage={renderPage} />
        </m.div>
      </AnimatePresence>
    </div>
  );
}

/** Active tab indicator sliding under the bottom bar (hidden on «Altro» sections). */
export function QGTabIndicator({ pathname }: { pathname: string }) {
  const order = useTabOrder();
  const rank = tabRank(pathname);
  const tabs = order.length + 1; // + the «Altro» button
  return (
    <m.span
      className="qg-tab-indicator"
      aria-hidden
      style={{ width: `calc(${String(100 / tabs)}% - 28px)` }}
      initial={false}
      animate={{
        x: `calc(${String(rank * 100)}% + ${String(rank * 28)}px)`,
        opacity: rank < order.length ? 1 : 0,
      }}
      transition={{ duration: 0.38, ease: IOS_EASE }}
    />
  );
}

function PageContent({
  outlet,
  renderPage,
}: {
  outlet: ReactNode;
  renderPage: (outlet: ReactNode, leaving: boolean) => ReactNode;
}) {
  return renderPage(outlet, !useIsPresent());
}
