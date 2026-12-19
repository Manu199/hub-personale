import { useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore, type MouseEvent } from 'react';
import { useLocation } from 'react-router';
import { currentPage } from './tabs';

/**
 * Tapping the section you are already on works like Instagram's home button: scrolled down, it
 * goes back to the top; already at the top, it reloads the page (data fetched again, entrance
 * played once more).
 */
let reloads = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Changes every time the current page is reloaded: use it in the page's key. */
export function usePageReloads(): number {
  return useSyncExternalStore(subscribe, () => reloads);
}

/** Click handler for a navigation link: on the page it points to, reload instead. */
export function useReloadOnReselect() {
  const queryClient = useQueryClient();
  const { pathname } = useLocation();
  return (to: string) => (event: MouseEvent) => {
    if (pathname !== to) return;
    event.preventDefault();
    const page = currentPage.current;
    if (page && page.scrollTop > 8) {
      page.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    reloads += 1;
    for (const listener of listeners) listener();
    void queryClient.invalidateQueries({ type: 'active' });
  };
}
