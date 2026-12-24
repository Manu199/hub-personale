import { useCallback, useEffect, useRef } from 'react';
import { motionOff } from './qg-motion';

/** How long the save button stays green before its window closes. */
const SAVED_MS = 650;

/**
 * Runs what follows a successful save (closing the window, opening the entry) after the green
 * tick of `QGSaveButton` has been seen; at once when nothing moves.
 *
 * If the form goes away meanwhile the step is dropped: the user has already moved on. With
 * `always` it runs then and there (a form that its own refetched data unmounts).
 */
export function useAfterSaved({ always = false } = {}): (next: () => void) => void {
  const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; next: () => void } | null>(null);
  useEffect(
    () => () => {
      const left = waiting.current;
      waiting.current = null;
      if (!left) return;
      clearTimeout(left.timer);
      if (always) left.next();
    },
    [always],
  );
  return useCallback((next) => {
    if (motionOff()) {
      next();
      return;
    }
    const timer = setTimeout(() => {
      waiting.current = null;
      next();
    }, SAVED_MS);
    waiting.current = { timer, next };
  }, []);
}

/** What `QGSaveButton` needs to know of a TanStack mutation. */
export interface Saving {
  status: 'idle' | 'pending' | 'success' | 'error';
  submittedAt: number;
}
