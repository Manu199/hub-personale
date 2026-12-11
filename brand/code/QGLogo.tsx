// Logo di QG come componente React.
// I colori arrivano dalle variabili di qg-theme.css, quindi cambia da solo con il tema chiaro/scuro.

type QGLogoProps = {
  /** "mark" = solo i tre livelli, "full" = livelli + scritta Quartier Generale */
  variant?: "mark" | "full";
  /** Altezza in px del segno */
  size?: number;
  className?: string;
};

export function QGMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={(size * 248) / 228}
      height={size}
      viewBox="0 0 248 228"
      className={className}
      role="img"
      aria-label="QG"
    >
      <rect x="18" y="158" width="230" height="70" rx="35" fill="var(--qg-layer-bot)" />
      <rect x="9" y="79" width="230" height="70" rx="35" fill="var(--qg-layer-mid)" />
      <rect x="0" y="0" width="230" height="70" rx="35" fill="var(--qg-layer-top)" />
    </svg>
  );
}

export function QGLogo({ variant = "full", size = 28, className }: QGLogoProps) {
  if (variant === "mark") return <QGMark size={size} className={className} />;
  return (
    <span
      className={className}
      style={{ display: "inline-flex", alignItems: "center", gap: size * 0.32 }}
    >
      <QGMark size={size} />
      <span
        style={{
          fontFamily: "var(--qg-font)",
          fontWeight: 600,
          fontSize: size * 0.66,
          letterSpacing: "-0.01em",
          color: "var(--qg-text)",
          lineHeight: 1,
        }}
      >
        Quartier Generale
      </span>
    </span>
  );
}
