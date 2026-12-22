import { useSyncExternalStore } from 'react';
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

/**
 * The tab a swipe leads to: 1 = the next one, -1 = the previous one. From a section of «Altro»
 * a swipe right goes back to the last tab.
 */
export function neighbourTab(pathname: string, towards: 1 | -1): string | null {
  const rank = Math.min(tabRank(pathname), order.length);
  return order[rank + towards] ?? null;
}

let loadSection: ((to: string) => void) | null = null;

/** The router says how to load the code of a section (it cannot be imported from here). */
export function setSectionLoader(loader: (to: string) => void): void {
  loadSection = loader;
}

/** Loads the code of the tabs ahead of time, so a swipe finds the next page ready. */
export function preloadSections(): void {
  for (const to of order) loadSection?.(to);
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
