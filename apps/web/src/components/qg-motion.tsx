import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * The «Tre livelli» animations of the brand kit (brand/motion/README.md, qg-motion.css) as
 * components, adapted from brand/motion/QGMotion.tsx. All of them stop, or only breathe, with
 * «riduci movimento».
 */

type MarkVariant = 'loader' | 'refresh' | 'idle' | 'success' | 'error' | 'pull' | 'still';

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
 * quickly the page opens, and more of them while a slow one is still loading.
 */
export function QGTopProgress({ active, page }: { active: boolean; page: string }) {
  const [sweep, setSweep] = useState({ page, running: false });
  // Adjusted during render: the bar starts together with the page's own movement.
  if (sweep.page !== page) setSweep({ page, running: true });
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

/** Refresh / sync: the bottom layer climbs back on top, in a loop. */
export function QGRefresh({
  size = 32,
  label = 'Aggiornamento in corso',
}: {
  size?: number;
  label?: string;
}) {
  return (
    <span role="status" className="inline-grid place-items-center">
      <QGAnimatedMark variant="refresh" size={size} label={label} />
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

/** Skeleton rows while a list waits for its data. */
export function QGSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Caricamento dei contenuti" className="grid gap-2.5">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-3 rounded-xl bg-card p-3">
          <div className="qg-skel size-9 flex-none rounded-lg" />
          <div className="grid flex-1 gap-2">
            <div className="qg-skel h-3 w-[70%]" />
            <div className="qg-skel h-2.5 w-[40%]" />
          </div>
        </div>
      ))}
    </div>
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

/** Saved / done: the top layer drops on the stack, the stack bounces and a tick is drawn. */
export function QGSuccess({
  size = 16,
  playKey = 0,
  className,
}: {
  size?: number;
  /** Change it (a counter) to play the animation again. */
  playKey?: number;
  className?: string;
}) {
  return (
    <span
      key={playKey}
      className={cn('qg-success relative inline-flex shrink-0', className)}
      aria-hidden
    >
      <QGAnimatedMark variant="still" size={size} />
      <svg
        className="qg-check absolute -right-1.5 -bottom-1"
        width={size * 0.75}
        height={size * 0.75}
        viewBox="0 0 40 40"
      >
        <path d="M8 21 l8 8 l16 -18" />
      </svg>
    </span>
  );
}

/** Something failed: the mark shakes and its top layer tilts in red. */
export function QGError({
  size = 16,
  playKey = 0,
  className,
}: {
  size?: number;
  /** Change it (a counter) to play the animation again. */
  playKey?: number;
  className?: string;
}) {
  // The class goes on the svg itself, so containers that style a leading svg (alerts) see it.
  return (
    <QGAnimatedMark
      key={playKey}
      variant="still"
      size={size}
      className={cn('qg-error', className)}
    />
  );
}
