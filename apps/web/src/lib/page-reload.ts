import { useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore, type MouseEvent } from 'react';
import { useLocation } from 'react-router';

/**
 * Tapping the section you are already on reloads it, like a phone app: its data is fetched
 * again, the page scrolls to the top and plays its entrance once more.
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
    reloads += 1;
    for (const listener of listeners) listener();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    void queryClient.invalidateQueries({ type: 'active' });
  };
}
