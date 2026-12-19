import { useEffect, useState, type CSSProperties } from 'react';
import { cn } from '@/lib/utils';

/**
 * The «Tre livelli» animations of the brand kit (brand/code/qg-motion.css) as components.
 * All of them stop, or only breathe, with «riduci movimento».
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

/** Thin bar at the top of the screen while another section is loading. */
export function QGTopProgress({ active }: { active: boolean }) {
  // Quick navigations would only flash it: it shows after a short wait.
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setVisible(true), 120);
    return () => {
      clearTimeout(timer);
      setVisible(false);
    };
  }, [active]);
  return active && visible ? (
    <div className="qg-topbar" role="progressbar" aria-label="Caricamento della pagina" />
  ) : null;
}

/** Empty state: the layers float gently above the message. */
export function QGEmpty({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center gap-3 text-center', className)}>
      <QGAnimatedMark variant="idle" size={40} />
      {children}
    </div>
  );
}

/** Saved / done: the top layer drops on the stack, the stack bounces and a tick is drawn. */
export function QGSuccess({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <span className={cn('qg-success relative inline-flex shrink-0', className)} aria-hidden>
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
export function QGError({ size = 16, className }: { size?: number; className?: string }) {
  // The class goes on the svg itself, so containers that style a leading svg (alerts) see it.
  return <QGAnimatedMark variant="still" size={size} className={cn('qg-error', className)} />;
}
