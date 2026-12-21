import { useEffect, useSyncExternalStore } from 'react';
import { NAV_ITEMS } from '@/app/nav-items';

/**
 * Phone tabs and pages, shared by the page transition, the swipe between tabs, pull to refresh
 * and the tap on the current tab (brand/motion/navigation).
 */

/** The bar holds five buttons: «Oggi» and «Altro» are fixed, these are the user's choice. */
export const CHOSEN_TABS_MAX = 3;
const DEFAULT_TABS = ['/diario', '/calendario', '/attivita'];
const KEY = 'qg.tabs';
const listeners = new Set<() => void>();

/** Known sections only, each once, at most three: the saved list may come from another version. */
function toOrder(chosen: unknown): readonly string[] {
  const known = Array.isArray(chosen)
    ? NAV_ITEMS.filter((item) => item.to !== '/' && chosen.includes(item.to))
        .map((item) => item.to)
        .sort((a, b) => chosen.indexOf(a) - chosen.indexOf(b))
    : DEFAULT_TABS;
  return ['/', ...known.slice(0, CHOSEN_TABS_MAX)];
}

function read(): readonly string[] {
  try {
    return toOrder(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return toOrder(null);
  }
}

let order = read();

/** Bottom bar tabs in order, «Oggi» first. */
export function tabOrder(): readonly string[] {
  return order;
}

/** The sections between «Oggi» and «Altro»; remembered on this device. */
export function setChosenTabs(chosen: readonly string[]): void {
  order = toOrder(chosen);
  try {
    localStorage.setItem(KEY, JSON.stringify(order.slice(1)));
  } catch {
    // Not remembered, still applied.
  }
  for (const listener of listeners) listener();
}

function subscribeOrder(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTabOrder(): readonly string[] {
  return useSyncExternalStore(subscribeOrder, tabOrder);
}

export function tabRank(pathname: string): number {
  const index = order.findIndex((path) =>
    path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`),
  );
  return index === -1 ? order.length : index;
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

/**
 * Set while something on the page is being dragged (Home cards): the tab swipe and the pull to
 * refresh leave the gesture alone.
 */
export const gestureLock: { current: boolean } = { current: false };

export function lockGestures(locked: boolean): void {
  gestureLock.current = locked;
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
      if (gestureLock.current) return;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 2 || elapsed > 600) return;
      const rank = tabRank(pathname);
      if (rank >= order.length) {
        // A section of «Altro»: a swipe right goes back to the last tab.
        if (dx > 0) navigate(order[order.length - 1] ?? '/');
        return;
      }
      const next = order[rank + (dx < 0 ? 1 : -1)];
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
