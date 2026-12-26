import { useQueryClient, type Query } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { QGPullRefresh } from '@/components/qg-motion';
import { currentPage, gestureLock } from './tabs';

/** Pixels of finger movement per pixel the page moves: the pull feels heavy, like iOS. */
const RESISTANCE = 0.5;
/** How far the page has to move for a release to refresh. */
const THRESHOLD = 70;
const MAX_PULL = 120;
/** Where the page rests while refreshing, under the indicator. */
const HOLD = 56;
/** Finger movement after which the touch is either a pull or something else. */
const DECIDE = 10;
/** A finger that rests this long is holding something (a card to move, a price on a chart). */
const HOLD_MS = 350;
/** The layers turn at least this long, also on pages that have nothing to fetch. */
const MIN_REFRESH_MS = 600;

/** Something under the finger moves up and down by itself: a slider, a book, a scrolled list. */
function movesByItself(target: EventTarget | null, page: HTMLElement): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('[data-no-pull], input[type="range"]')) return true;
  for (let element = target; element !== page;) {
    if (element.scrollTop > 0) return true;
    if (!element.parentElement) return false;
    element = element.parentElement;
  }
  return false;
}

/** What never changes (the covers and pages of the books) is not read again, unless it failed. */
function canChange(query: Query): boolean {
  return (
    query.state.status === 'error' ||
    query.observers.some(({ options }) => options.staleTime !== Infinity)
  );
}

/**
 * Pull to refresh on phones, on every page (kit «Trascina per aggiornare»): pulling the page down from its top
 * shows the layers one by one; past the threshold a release refetches the page's data while the
 * layers rotate. Only a touch that starts downwards counts: a sideways swipe usually drifts down
 * too, and on the first tab there is no page change to claim it. Touch listeners are not passive, so the pull replaces Safari's bounce.
 */
export function PullToRefresh({ enabled }: { enabled: boolean }) {
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    const pages = document.querySelector<HTMLElement>('.qg-pages');
    if (!enabled || !pages) return;
    let startY: number | null = null;
    let startX = 0;
    let startedAt = 0;
    let pulling = false;
    let pull = 0;
    const body = () => currentPage.current?.firstElementChild as HTMLElement | null;
    const move = (distance: number, animated: boolean) => {
      const element = body();
      if (!element) return;
      element.style.transition = animated
        ? 'transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1)'
        : 'none';
      element.style.transform = distance > 0 ? `translateY(${String(distance)}px)` : '';
    };
    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      const page = currentPage.current;
      if (busy.current || !touch || event.touches.length > 1 || !page || page.scrollTop > 0) return;
      if (movesByItself(event.target, page)) return;
      startedAt = event.timeStamp;
      startY = touch.clientY;
      startX = touch.clientX;
      pulling = false;
      pull = 0;
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      const page = currentPage.current;
      if (startY === null || !touch || !page) return;
      if (gestureLock.current || event.touches.length > 1) {
        if (pull > 0) move(0, false);
        startY = null;
        pull = 0;
        setProgress(0);
        return;
      }
      const distance = touch.clientY - startY;
      if (!pulling) {
        const sideways = Math.abs(touch.clientX - startX);
        if (Math.max(sideways, Math.abs(distance)) < DECIDE) {
          // Not decided yet, but Safari must not start its own bounce.
          if (distance > 0 && page.scrollTop <= 0) event.preventDefault();
          return;
        }
        if (distance < sideways * 1.5 || event.timeStamp - startedAt > HOLD_MS) {
          startY = null;
          return;
        }
        pulling = true;
      }
      if (distance <= 0 || page.scrollTop > 0) {
        if (pull > 0) move(0, false);
        pull = 0;
        setProgress(0);
        return;
      }
      event.preventDefault();
      pull = Math.min(MAX_PULL, distance * RESISTANCE);
      move(pull, false);
      setProgress(pull / THRESHOLD);
    };
    const onEnd = () => {
      if (startY === null) return;
      startY = null;
      if (pull < THRESHOLD) {
        move(0, true);
        setProgress(0);
        return;
      }
      busy.current = true;
      setRefreshing(true);
      move(HOLD, true);
      void Promise.all([
        queryClient.refetchQueries({ type: 'active', predicate: canChange }),
        new Promise((resolve) => setTimeout(resolve, MIN_REFRESH_MS)),
      ]).finally(() => {
        busy.current = false;
        setRefreshing(false);
        setProgress(0);
        move(0, true);
      });
    };
    pages.addEventListener('touchstart', onStart, { passive: true });
    pages.addEventListener('touchmove', onMove, { passive: false });
    pages.addEventListener('touchend', onEnd);
    pages.addEventListener('touchcancel', onEnd);
    return () => {
      pages.removeEventListener('touchstart', onStart);
      pages.removeEventListener('touchmove', onMove);
      pages.removeEventListener('touchend', onEnd);
      pages.removeEventListener('touchcancel', onEnd);
    };
  }, [enabled, queryClient]);

  if (!enabled || (progress === 0 && !refreshing)) return null;
  return (
    <div
      className="qg-pull-place pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center"
      aria-live="polite"
    >
      <QGPullRefresh progress={progress} refreshing={refreshing} />
    </div>
  );
}
