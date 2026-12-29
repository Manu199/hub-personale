import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Service } from '@qg/shared';
import { qgReplay } from '@/lib/qg-motion';
import { isSwiping } from '@/lib/pager';
import { cn } from '@/lib/utils';

/**
 * The «Tre livelli» animations of the brand kit (brand/motion/README.md, qg-motion.css) as
 * components, adapted from brand/motion/QGMotion.tsx. All of them stop, or only breathe, with
 * «riduci movimento».
 */

type MarkVariant = 'loader' | 'refresh' | 'idle' | 'pull' | 'still';

/** Stacked layers (resting positions); `refresh` and `pull` place them with transforms. */
const STACKED = [
  { className: 'qg-l-bot', x: 18, y: 158 },
  { className: 'qg-l-mid', x: 9, y: 79 },
  { className: 'qg-l-top', x: 0, y: 0 },
] as const;

export function QGAnimatedMark({
  variant,
  size = 32,
  className,
  style,
  label,
}: {
  variant: MarkVariant;
  /** Height in px. */
  size?: number;
  className?: string;
  style?: CSSProperties;
  /** Announced to screen readers; without it the mark is decorative. */
  label?: string;
}) {
  const moving = variant === 'refresh' || variant === 'pull';
  return (
    <svg
      width={(size * 248) / 228}
      height={size}
      viewBox="0 0 248 228"
      className={cn('qg-mark shrink-0', variant !== 'still' && `qg-${variant}`, className)}
      style={style}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {STACKED.map((layer) => (
        <rect
          key={layer.className}
          className={layer.className}
          x={moving ? 0 : layer.x}
          y={moving ? 0 : layer.y}
          width="230"
          height="70"
          rx="35"
        />
      ))}
    </svg>
  );
}

/** Small «saving…» indicator: three bars breathing in turn. Sits next to a button's text. */
export function QGSaving({ className }: { className?: string }) {
  return (
    <span className={cn('qg-saving', className)} aria-hidden>
      <i />
      <i />
      <i />
    </span>
  );
}

/** Upload progress as the three layers: the bottom one fills first. `value` 0–100. */
export function QGUpload({ value, label }: { value: number; label: string }) {
  return (
    <div
      className="qg-upload"
      style={{ '--v': Math.max(0, Math.min(100, value)) } as CSSProperties}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value)}
    >
      <div />
      <div />
      <div />
    </div>
  );
}

/** One pass of the page-change bar (`qg-sweep` in qg-motion.css). */
const SWEEP_MS = 1200;

/**
 * Thin bar at the top of the screen when the section changes: at least one whole pass, however
 * quickly the page opens, and more of them while a slow one is still loading. A swipe already
 * shows the next page under the finger: no bar, unless its code is slow to arrive.
 */
export function QGTopProgress({ active, page }: { active: boolean; page: string }) {
  const [sweep, setSweep] = useState({ page, running: false });
  // Adjusted during render: the bar starts together with the page's own movement.
  if (sweep.page !== page) setSweep({ page, running: !isSwiping() });
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setSlow(true), 120);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [active]);

  const loading = active && slow;
  const visible = loading || sweep.running;
  const shownAt = useRef(0);
  useEffect(() => {
    if (visible) shownAt.current = performance.now();
  }, [visible]);
  useEffect(() => {
    if (!sweep.running || loading) return;
    // Leaves at the end of a pass, never halfway across the screen.
    const left = SWEEP_MS - ((performance.now() - shownAt.current) % SWEEP_MS);
    const timer = setTimeout(() => setSweep((current) => ({ ...current, running: false })), left);
    return () => {
      clearTimeout(timer);
    };
  }, [sweep, loading]);

  if (!visible) return null;
  return loading ? (
    <div className="qg-topbar" role="progressbar" aria-label="Caricamento della pagina" />
  ) : (
    <div className="qg-topbar" aria-hidden />
  );
}

/** Empty state: the layers float gently above the message (and an optional title). */
export function QGEmpty({
  title,
  children,
  size = 36,
  className,
}: {
  title?: string;
  children?: ReactNode;
  size?: number;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center gap-3 text-center', className)}>
      <QGAnimatedMark variant="idle" size={size} />
      {title && <p className="font-semibold text-foreground">{title}</p>}
      {children}
    </div>
  );
}

/** Generic wait: the layers settle from the bottom up, again and again. */
export function QGLoader({ size = 32, label = 'Caricamento' }: { size?: number; label?: string }) {
  return (
    <span role="status" className="inline-grid place-items-center">
      <QGAnimatedMark variant="loader" size={size} label={label} />
    </span>
  );
}

/** Pull to refresh: `progress` 0→1 while pulling, `refreshing` after the release. */
export function QGPullRefresh({
  progress,
  refreshing,
  size = 30,
}: {
  progress: number;
  refreshing: boolean;
  size?: number;
}) {
  return (
    <QGAnimatedMark
      variant="pull"
      size={size}
      className={refreshing ? 'is-refreshing' : ''}
      label={refreshing ? 'Aggiornamento in corso' : 'Trascina per aggiornare'}
      style={{ '--p': Math.max(0, Math.min(1, progress)) } as CSSProperties}
    />
  );
}

const SPLASH_ID = 'qg-splash';
const SPLASH_SEEN = 'qg.splash.seen';
/** The kit's animation ends at about 1.4 s; the finished logo then stays until this moment. */
const SPLASH_MS = 3000;

/** How long the splash must still stay, counted from its first paint (a slow network delays it). */
function splashTimeLeft(): number {
  let firstStart = false;
  try {
    firstStart = sessionStorage.getItem(SPLASH_SEEN) === null;
    sessionStorage.setItem(SPLASH_SEEN, '1');
  } catch {
    // Storage refused (private mode): treat it as a later start.
  }
  const installed = window.matchMedia('(display-mode: standalone)').matches;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still || (!firstStart && !installed)) return 0;
  const firstPaint = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
  return Math.max(0, firstPaint + SPLASH_MS - performance.now());
}

/**
 * Start-up splash (kit «Avvio dell'app»). It is static markup in index.html (`#qg-splash`), so it
 * plays from the very first paint, before the JavaScript arrives, and never restarts; this
 * component only makes it leave once `ready`. The installed app always plays the whole animation
 * (owner's choice), a browser tab only at the first start of its session; reloads of a tab and
 * reduced motion leave as soon as QG is ready.
 */
export function QGSplash({ ready }: { ready: boolean }) {
  useEffect(() => {
    if (!ready) return;
    const splash = document.getElementById(SPLASH_ID);
    if (!splash || splash.classList.contains('is-leaving')) return;
    const leave = window.setTimeout(() => {
      splash.classList.add('is-leaving');
      window.setTimeout(() => {
        splash.remove();
      }, 450);
    }, splashTimeLeft());
    return () => {
      window.clearTimeout(leave);
    };
  }, [ready]);
  return null;
}

/** Badge of a result: the kit's padding is made for a bigger drawing, here it follows the size. */
const badge = (size: number): CSSProperties => ({
  width: size,
  height: size,
  padding: size * 0.18,
});

/**
 * 6. Saved / done: the top layer drops on the stack with a green glow, and a green badge with a
 * tick comes in beside it.
 */
export function QGSuccess({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn('qg-success inline-flex shrink-0 items-center gap-1', className)}
      aria-hidden
    >
      <QGAnimatedMark variant="still" size={size} />
      <svg className="qg-check" style={badge(size * 0.8)} viewBox="0 0 40 40">
        <path d="M8 21 l8 8 l16 -18" />
      </svg>
    </span>
  );
}

/**
 * 7. Something failed: the mark shakes with a red glow, its top layer turns red and a red badge
 * with a cross comes in beside it. The message next to it says what happened.
 */
export function QGError({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn('qg-failed inline-flex shrink-0 items-center gap-1', className)}
      aria-hidden
    >
      <QGAnimatedMark variant="still" size={size} />
      <svg
        className="qg-xmark"
        style={{ width: size * 0.8, height: size * 0.8 }}
        viewBox="0 0 40 40"
      >
        <path d="M13 13l14 14" />
        <path d="M27 13L13 27" />
      </svg>
    </span>
  );
}

/** 17. Beside live data: a green dot that pulses, or grey and still when prices do not move. */
export function QGLive({ live }: { live: boolean }) {
  return <span className={cn('qg-live', !live && 'is-delayed')} aria-hidden />;
}

/** 17 again, for a service: it pulses while it answers, red and still when it does not, else grey. */
export function QGServiceDot({
  status,
  className,
}: {
  status: Service['status'];
  className?: string;
}) {
  return (
    <span
      className={cn(
        'qg-live shrink-0',
        status !== 'up' && 'is-delayed',
        status === 'down' && 'bg-destructive',
        className,
      )}
      aria-hidden
    />
  );
}

/** 27. How many things wait for the user: it jumps when the number grows and goes away at zero. */
export function QGBadge({
  count,
  label,
  className,
}: {
  count: number;
  /** "3 schede da ripassare", for screen readers. */
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const before = useRef(count);
  useEffect(() => {
    if (count > before.current && ref.current) qgReplay(ref.current, 'is-bump');
    before.current = count;
  }, [count]);
  if (count === 0) return null;
  return (
    <span ref={ref} className={cn('qg-badge', className)}>
      <span aria-hidden>{count > 99 ? '99+' : count}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** 23. A text that changes by itself (the greeting): the new one comes in from below. */
export function QGSwapText({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const before = useRef(text);
  useEffect(() => {
    if (text !== before.current && ref.current) qgReplay(ref.current, 'is-swapping');
    before.current = text;
  }, [text]);
  return (
    <span ref={ref} className="qg-greeting-swap">
      {text}
    </span>
  );
}
