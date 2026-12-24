import { useReducedMotion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useOutlet } from 'react-router';
import { heldSwipe, IOS_EASE, Pager, type Swipe } from './pager';
import {
  currentPage,
  gestureLock,
  lockGestures,
  neighbourTab,
  preloadSections,
  tabRank,
  useIsMobile,
  useTabOrder,
} from './tabs';

/**
 * Moving between pages (look from brand/motion/navigation). The leaving page keeps its own
 * content: the outlet element is kept when the page changes, so there is no `<Routes location>`.
 *
 * On phones the direction follows the tab order: towards a tab on the right the new page comes
 * in from the right and the old one slides left, darkening; back to the left, the opposite. The
 * sections of «Altro» count as after every tab. From `md` up (sidebar, no tab bar) pages just
 * rise and fade in. With «riduci movimento» a tap is a short fade.
 *
 * A horizontal swipe is held by the finger: the next page is opened as soon as the swipe begins
 * and comes in beside the current one; the release completes the change or takes it back.
 *
 * Every page scrolls inside its own `.qg-page`, not the body, so the leaving page does not jump.
 */

interface Page {
  key: string;
  outlet: ReactNode;
}
interface View extends Page {
  pathname: string;
  leaving: Page | null;
  /** 1 = forwards (comes in from the right), -1 = backwards (comes in from the left). */
  direction: number;
}

const TAP_MS = 360;
/** The router did not answer (offline, a blocked navigation): put things back. */
const GIVE_UP_MS = 4000;

const address = () => window.location.pathname + window.location.search;

/** Out of focus, of touches and of the accessibility tree. */
function setHidden(element: HTMLElement | null, hidden: boolean): void {
  if (!element) return;
  element.inert = hidden;
  if (hidden) element.setAttribute('aria-hidden', 'true');
  else element.removeAttribute('aria-hidden');
}

/**
 * The pages container. `pageKey` decides when a new page comes in (one per section, plus the
 * reload counter); `pathname` gives the direction. `renderPage` wraps the outlet (padding etc.).
 */
export function QGPageTransition({
  pageKey,
  pathname,
  navigate,
  renderPage,
}: {
  pageKey: string;
  pathname: string;
  navigate: (to: string | -1, options?: { replace?: boolean }) => void;
  /** `key`: the page's own `pageKey`, while it leaves too. `leaving`: it is going away. */
  renderPage: (outlet: ReactNode, key: string, leaving: boolean) => ReactNode;
}) {
  const reduce = useReducedMotion() ?? false;
  const mobile = useIsMobile();
  const outlet = useOutlet();
  const [view, setView] = useState<View>({
    key: pageKey,
    outlet,
    pathname,
    leaving: null,
    direction: 1,
  });
  // Adjusted during render: the leaving page is drawn together with the new one.
  if (view.key !== pageKey) {
    setView({
      key: pageKey,
      outlet,
      pathname,
      leaving: { key: view.key, outlet: view.outlet },
      direction: Math.sign(tabRank(pathname) - tabRank(view.pathname)) || view.direction,
    });
  } else if (view.outlet !== outlet || view.pathname !== pathname) {
    setView({ ...view, outlet, pathname });
  }

  const pages = useRef<HTMLDivElement>(null);
  const nodes = useRef(new Map<string, HTMLElement>());
  /** Where each page was scrolled when a swipe left it. */
  const scrolls = useRef(new Map<string, number>());
  const [pager] = useState(() => new Pager());
  const { key, leaving, direction } = view;
  const leavingKey = leaving?.key ?? null;

  useLayoutEffect(() => {
    const node = nodes.current.get(key) ?? null;
    const old = leavingKey === null ? null : (nodes.current.get(leavingKey) ?? null);
    currentPage.current = node;
    setHidden(node, false);
    if (!node || !old) {
      // (A new swipe may have started already: it owns the styles.)
      if (!heldSwipe.current) pager.reset();
      return;
    }
    const finish = () => {
      setView((current) => (current.key === key ? { ...current, leaving: null } : current));
    };
    for (const element of [node, old]) {
      // (The DOM of the unit tests has no animations.)
      if ('getAnimations' in element) {
        for (const animation of element.getAnimations()) animation.cancel();
      }
    }
    const held = heldSwipe.current;
    if (leavingKey !== null) scrolls.current.set(leavingKey, old.scrollTop);
    if (held?.phase === 'back') {
      // Already back in place under the user's eyes: only the other page has to go.
      heldSwipe.current = null;
      setHidden(old, true);
      finish();
      return;
    }
    if (mobile || held) {
      pager.setLayers(direction > 0 ? { left: old, right: node } : { left: node, right: old });
    }
    if (held) {
      held.arrived = true;
      // The page was beside this one all along: it does not come in again, nor from its top.
      settleEntrance(node);
      node.scrollTop = scrolls.current.get(key) ?? 0;
      if (held.phase === 'commit') {
        completeSwipe(pager, held, () => {
          if (heldSwipe.current === held) heldSwipe.current = null;
          finish();
        });
      } else pager.place(held.p);
      return;
    }
    setHidden(old, true);
    if (typeof node.animate !== 'function') {
      finish();
    } else if (reduce) {
      // Nothing moves: the old page goes at once and the new one fades in.
      node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150 });
      finish();
    } else if (mobile) {
      pager.slide(direction > 0 ? 1 : 0, direction > 0 ? 0 : 1, TAP_MS, finish);
    } else {
      node.style.zIndex = '3';
      old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
      node.animate(
        [
          { opacity: 0, transform: 'translateY(16px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      ).onfinish = () => {
        node.style.removeProperty('z-index');
        finish();
      };
    }
  }, [key, leavingKey, direction, mobile, reduce, pager]);

  useEffect(() => {
    const element = pages.current;
    if (!mobile || !element) return;
    // The code of the tabs is ready before the first swipe.
    const preload = setTimeout(preloadSections, 1500);
    let start: { x: number; y: number; id: number; time: number; row: boolean } | null = null;
    let giveUp: ReturnType<typeof setTimeout> | undefined;

    const release = (held: Swipe) => {
      clearTimeout(giveUp);
      // Already over: whatever is on screen now is not of this swipe.
      if (heldSwipe.current !== held) return;
      heldSwipe.current = null;
      // With two pages the styles go away together with the leaving one (layout effect above).
      if (held.arrived) setView((current) => ({ ...current, leaving: null }));
      else pager.reset();
    };
    const down = (event: PointerEvent) => {
      start = null;
      if (event.pointerType === 'mouse' || !event.isPrimary) return;
      // Swiping on without waiting: the previous change is completed at once.
      if (heldSwipe.current?.phase === 'commit' && heldSwipe.current.arrived)
        release(heldSwipe.current);
      if (heldSwipe.current) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[data-no-swipe], input, textarea, select, [contenteditable]')) return;
      // The edges belong to Safari's back and forward gestures.
      if (event.clientX < 24 || event.clientX > window.innerWidth - 24) return;
      start = {
        x: event.clientX,
        y: event.clientY,
        id: event.pointerId,
        time: event.timeStamp,
        row: Boolean(target?.closest('[data-swipe-left]')),
      };
    };
    const begin = (event: PointerEvent, to: string, towards: 1 | -1) => {
      const node = currentPage.current;
      const p = towards > 0 ? 1 : 0;
      heldSwipe.current = {
        phase: 'drag',
        direction: towards,
        from: address(),
        fromRank: tabRank(window.location.pathname),
        toRank: tabRank(to),
        startX: event.clientX,
        p,
        arrived: false,
        speed: 0,
        last: { x: event.clientX, time: event.timeStamp },
        duration: 0,
      };
      lockGestures(true);
      pager.setLayers(towards > 0 ? { left: node, right: null } : { left: null, right: node });
      navigate(to);
    };
    const move = (event: PointerEvent) => {
      if (event.pointerId !== start?.id) return;
      const held = heldSwipe.current;
      if (!held) {
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        const towards = dx < 0 ? 1 : -1;
        const to = neighbourTab(window.location.pathname, towards);
        // To the left the rows of the lists move on their own (QGSwipeRow).
        const rowsOwn = start.row && dx < 0;
        if (gestureLock.current || rowsOwn || Math.abs(dx) < Math.abs(dy) * 1.5 || to === null) {
          start = null;
          return;
        }
        begin(event, to, towards);
        return;
      }
      if (held.phase !== 'drag') return;
      const moved = (event.clientX - held.startX) / element.clientWidth;
      held.p = Math.min(1, Math.max(0, held.direction > 0 ? 1 + moved : moved));
      const elapsed = event.timeStamp - held.last.time;
      if (elapsed > 0) {
        held.speed = held.speed * 0.4 + ((event.clientX - held.last.x) / elapsed) * 0.6;
        held.last = { x: event.clientX, time: event.timeStamp };
      }
      pager.place(held.p);
      moveIndicator(rankOf(held, held.p), 0);
    };
    const end = (event: PointerEvent) => {
      if (event.pointerId !== start?.id) return;
      const { x, time } = start;
      start = null;
      const held = heldSwipe.current;
      if (held?.phase !== 'drag') return;
      lockGestures(false);
      // A finger that stopped before leaving the screen has no speed left.
      const speed = event.timeStamp - held.last.time > 100 ? 0 : -held.direction * held.speed;
      const travelled = held.direction > 0 ? 1 - held.p : held.p;
      // A quick flick counts as a whole too: a busy phone delivers its last steps late.
      const flick = event.timeStamp - time < 450 && Math.abs(event.clientX - x) > 60;
      const commit =
        event.type === 'pointerup' &&
        (speed > 0.35 || ((flick || travelled > 0.38) && speed > -0.2));
      const distance = (commit ? 1 - travelled : travelled) * element.clientWidth;
      held.duration = Math.min(340, Math.max(160, (distance / Math.max(Math.abs(speed), 0.9)) * 2));
      const started = held.direction > 0 ? 1 : 0;
      moveIndicator(commit ? held.toRank : held.fromRank, held.duration);
      giveUp = setTimeout(release, GIVE_UP_MS, held);
      if (commit) {
        held.phase = 'commit';
        // Otherwise the page completes the swipe when it is mounted.
        if (held.arrived) {
          completeSwipe(pager, held, () => {
            release(held);
          });
        }
        return;
      }
      held.phase = 'cancel';
      pager.slide(held.p, started, held.duration, () => {
        clearTimeout(giveUp);
        if (address() === held.from) {
          // The router had not moved yet: stop it where it is.
          navigate(held.from, { replace: true });
          release(held);
          return;
        }
        held.phase = 'back';
        giveUp = setTimeout(release, 1000, held);
        navigate(-1);
      });
    };
    // Once the page is held, nothing else scrolls.
    const hold = (event: TouchEvent) => {
      if (heldSwipe.current?.phase === 'drag' && event.cancelable) event.preventDefault();
    };
    element.addEventListener('pointerdown', down);
    element.addEventListener('touchmove', hold, { passive: false });
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => {
      clearTimeout(preload);
      clearTimeout(giveUp);
      if (heldSwipe.current?.phase === 'drag') lockGestures(false);
      heldSwipe.current = null;
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('touchmove', hold);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, [mobile, navigate, pager]);

  // Always in the same order: moving a node in the document would lose its scroll position.
  const drawn: Page[] = [{ key, outlet: view.outlet }, ...(leaving ? [leaving] : [])].sort(
    (a, b) => (a.key < b.key ? -1 : 1),
  );
  return (
    <div className="qg-pages" ref={pages}>
      {drawn.map((page) => (
        <div
          key={page.key}
          ref={(node) => {
            if (!node) return;
            nodes.current.set(page.key, node);
            const all = nodes.current;
            return () => {
              all.delete(page.key);
            };
          }}
          className="qg-page"
        >
          {renderPage(page.outlet, page.key, page.key !== key)}
        </div>
      ))}
      <span
        className="qg-page-shade"
        aria-hidden
        ref={(node) => {
          pager.attachShade(node);
        }}
      />
    </div>
  );
}

/** Puts the entrance animations of a page at their end (the endless ones, loaders, go on). */
function settleEntrance(page: HTMLElement): void {
  if (!('getAnimations' in page)) return;
  for (const animation of page.getAnimations({ subtree: true })) {
    if (animation.effect?.getComputedTiming().endTime !== Infinity) animation.finish();
  }
}

function completeSwipe(pager: Pager, held: Swipe, done: () => void): void {
  pager.slide(held.p, held.direction > 0 ? 0 : 1, held.duration, done);
}

function rankOf(held: Swipe, p: number): number {
  const travelled = held.direction > 0 ? 1 - p : p;
  return held.fromRank + (held.toRank - held.fromRank) * travelled;
}

/** The indicator on screen; a swipe moves it together with the page. */
const indicator: { current: HTMLElement | null; tabs: number } = { current: null, tabs: 0 };

function moveIndicator(rank: number, duration: number): void {
  const element = indicator.current;
  if (!element) return;
  element.style.transition =
    duration > 0
      ? `transform ${String(duration)}ms ${IOS_EASE}, opacity ${String(duration)}ms`
      : 'none';
  element.style.transform = `translateX(calc(${String(rank * 100)}% + ${String(rank * 28)}px))`;
  // It fades out towards the sections of «Altro».
  element.style.opacity = String(Math.min(1, Math.max(0, indicator.tabs - rank)));
}

/** Active tab indicator sliding under the bottom bar (hidden on «Altro» sections). */
export function QGTabIndicator({ pathname }: { pathname: string }) {
  const order = useTabOrder();
  const rank = tabRank(pathname);
  const placed = useRef(false);
  useLayoutEffect(() => {
    indicator.tabs = order.length;
    // Held by a finger: the swipe moves it.
    if (gestureLock.current) return;
    moveIndicator(rank, placed.current ? 380 : 0);
    placed.current = true;
  }, [rank, order.length]);
  return (
    <span
      ref={(node) => {
        indicator.current = node;
      }}
      className="qg-tab-indicator"
      aria-hidden
      // One place per tab, plus the «Altro» button.
      style={{ width: `calc(${String(100 / (order.length + 1))}% - 28px)` }}
    />
  );
}
