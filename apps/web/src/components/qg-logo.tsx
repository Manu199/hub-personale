import { cn } from '@/lib/utils';

/** «Tre livelli»: the kit's mark. Decorative: the text next to it (or the link) has the name. */
export function QGMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={(size * 248) / 228}
      height={size}
      viewBox="0 0 248 228"
      className={cn('shrink-0', className)}
      aria-hidden
    >
      <rect x="18" y="158" width="230" height="70" rx="35" fill="var(--qg-layer-bot)" />
      <rect x="9" y="79" width="230" height="70" rx="35" fill="var(--qg-layer-mid)" />
      <rect x="0" y="0" width="230" height="70" rx="35" fill="var(--qg-layer-top)" />
    </svg>
  );
}

/**
 * Mark + «Quartier Generale», side by side or stacked (adapted from brand/code/QGLogo.tsx).
 * Colours come from the theme variables, so it follows light and dark by itself.
 */
export function QGLogo({
  size = 24,
  stacked = false,
  className,
}: {
  /** Height of the mark in px; the text scales with it. */
  size?: number;
  stacked?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn('inline-flex items-center', stacked && 'flex-col', className)}
      style={{ gap: size * 0.32 }}
    >
      <QGMark size={size} />
      <span
        className="leading-none font-semibold tracking-[-0.01em] whitespace-nowrap text-foreground"
        style={{ fontSize: size * (stacked ? 0.42 : 0.66) }}
      >
        Quartier Generale
      </span>
    </span>
  );
}
