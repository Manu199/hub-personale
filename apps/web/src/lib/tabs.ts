import { useEffect, useSyncExternalStore } from 'react';

/**
 * Phone tabs and pages, shared by the page transition, the swipe between tabs, pull to refresh
 * and the tap on the current tab (brand/motion/navigation).
 */

/** Bottom bar tabs, in order: Oggi, Diario, Calendario, Attività. */
export const TAB_ORDER = ['/', '/diario', '/calendario', '/attivita'] as const;

export function tabRank(pathname: string): number {
  const index = TAB_ORDER.findIndex((path) =>
    path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`),
  );
  return index === -1 ? TAB_ORDER.length : index;
}

const MOBILE_QUERY = '(max-width: 767.98px)';

function subscribeMobile(listener: () => void) {
  const query = window.matchMedia(MOBILE_QUERY);
  query.addEventListener('change', listener);
  return () => {
    query.removeEventListener('change', listener);
  };
}

/** True below the `md` breakpoint (bottom bar, no sidebar). */
export function useIsMobile(): boolean {
  return useSyncExternalStore(subscribeMobile, () => window.matchMedia(MOBILE_QUERY).matches);
}

/** The scroll element of the page on screen (the newest one while two are animating). */
export const currentPage: { current: HTMLElement | null } = { current: null };

/**
 * Horizontal swipe on the page to go to the next or previous tab (phones only). Gestures that
 * start on `[data-no-swipe]` (calendar, charts, editor, horizontal scrollers), on form fields,
 * or within 24 px of the screen edges (Safari's back/forward gesture) are ignored.
 */
export function useSwipeTabs(enabled: boolean, pathname: string, navigate: (to: string) => void) {
  useEffect(() => {
    if (!enabled) return;
    const pages = document.querySelector('.qg-pages');
    if (!pages) return;
    let startX: number | null = null;
    let startY = 0;
    let startTime = 0;
    const down = (event: Event) => {
      if (!(event instanceof PointerEvent) || event.pointerType === 'mouse') return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[data-no-swipe], input, textarea, select, [contenteditable]')) return;
      if (event.clientX < 24 || event.clientX > window.innerWidth - 24) return;
      startX = event.clientX;
      startY = event.clientY;
      startTime = performance.now();
    };
    const up = (event: PointerEvent) => {
      if (startX === null) return;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      const elapsed = performance.now() - startTime;
      startX = null;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 2 || elapsed > 600) return;
      const rank = tabRank(pathname);
      if (rank >= TAB_ORDER.length) {
        // A section of «Altro»: a swipe right goes back to the last tab.
        if (dx > 0) navigate(TAB_ORDER[TAB_ORDER.length - 1] ?? '/');
        return;
      }
      const next = TAB_ORDER[rank + (dx < 0 ? 1 : -1)];
      if (next) navigate(next);
    };
    const cancel = () => {
      startX = null;
    };
    pages.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      pages.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  }, [enabled, pathname, navigate]);
}
