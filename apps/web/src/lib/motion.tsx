import {
  AnimatePresence,
  LazyMotion,
  MotionConfig,
  type HTMLMotionProps,
  type Transition,
} from 'motion/react';
import * as m from 'motion/react-m';
import type { ReactNode } from 'react';
import { cn } from './utils';

/**
 * Motion for the logged-in app (the `motion` library, loaded through LazyMotion so only the
 * features used here end up in the bundle). Movement is short and quiet, like native apps:
 * things slide a few pixels and fade, nothing bounces. With "reduce motion" on in the system,
 * movement and size changes are skipped and only fades remain.
 */

/** A soft spring for things that move into place (indicators, rows that change position). */
const SPRING: Transition = { type: 'spring', stiffness: 520, damping: 42, mass: 0.8 };
/** Ease-out curve shared by everything that appears: fast start, long gentle landing. */
const EASE_OUT = [0.22, 1, 0.36, 1] as const;
/** A page that comes in: slow enough to be seen as one smooth movement. */
const PAGE_ENTER: Transition = { duration: 0.45, ease: EASE_OUT };

const loadFeatures = () => import('./motion-features').then((module) => module.default);

export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user" transition={SPRING}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}

/**
 * Page content fades in and rises 16 px (0.45 s) when the section changes. There is no exit animation on
 * purpose: the new page shows up at once instead of waiting for the old one to leave.
 */
export function PageTransition({
  pageKey,
  reloadKey = 0,
  children,
}: {
  pageKey: string;
  /** Changes when the same page is reloaded, to play the entrance again. */
  reloadKey?: number;
  children: ReactNode;
}) {
  return (
    <m.div
      key={`${pageKey}#${String(reloadKey)}`}
      className="qg-page"
      data-page={pageKey === '' ? 'home' : pageKey}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={PAGE_ENTER}
    >
      {children}
    </m.div>
  );
}

/**
 * The highlight behind the selected item of a group (tabs, navigation). The same `layoutId`
 * in a group makes it slide from the old item to the new one. The parent needs `relative`.
 */
export function SelectionIndicator({
  layoutId,
  className,
}: {
  layoutId: string;
  className?: string;
}) {
  return (
    <m.span
      layoutId={layoutId}
      aria-hidden
      className={cn('absolute inset-0 -z-10', className)}
      transition={SPRING}
    />
  );
}

/** A list whose rows fade in when added, fade and fold away when removed, and slide when moved. */
export function AnimatedList({ children }: { children: ReactNode }) {
  return <AnimatePresence initial={false}>{children}</AnimatePresence>;
}

/** A row of an `AnimatedList`; it must have a stable `key`. */
export function AnimatedItem({ className, children, ...props }: HTMLMotionProps<'li'>) {
  return (
    <m.li
      layout="position"
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ ...SPRING, opacity: { duration: 0.15 } }}
      className={cn('overflow-hidden', className)}
      {...props}
    >
      {children}
    </m.li>
  );
}

/**
 * A card of a grid that comes in after the page, one after the other (`index` = its place),
 * so the eye follows them in reading order. Past the eighth they all start together.
 */
export function StaggerItem({
  index,
  className,
  children,
}: {
  index: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <m.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: EASE_OUT, delay: 0.12 + Math.min(index, 8) * 0.06 }}
      className={className}
    >
      {children}
    </m.div>
  );
}

/**
 * Swaps an icon with a small spin and pop when `swapKey` changes (eye → crossed eye, play →
 * pause, copy → tick). The icon keeps its size: the wrapper is an inline box around it.
 */
export function IconSwap({ swapKey, children }: { swapKey: string; children: ReactNode }) {
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <m.span
        key={swapKey}
        className="inline-flex"
        initial={{ opacity: 0, scale: 0.4, rotate: -60 }}
        animate={{ opacity: 1, scale: 1, rotate: 0 }}
        exit={{ opacity: 0, scale: 0.4, rotate: 60 }}
        transition={{ type: 'spring', stiffness: 600, damping: 30 }}
      >
        {children}
      </m.span>
    </AnimatePresence>
  );
}
