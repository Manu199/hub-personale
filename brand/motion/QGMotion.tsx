// Animazioni di QG come componenti React.
// Richiedono qg-theme.css e qg-motion.css importati nel CSS globale.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

const W = 248;
const H = 228;
const LAYERS = [
  { cls: "qg-l-bot", x: 18, y: 158 },
  { cls: "qg-l-mid", x: 9, y: 79 },
  { cls: "qg-l-top", x: 0, y: 0 },
] as const;

type MarkProps = {
  /** Altezza in px */
  size?: number;
  /** Classe di animazione (qg-loader, qg-refresh, ...) */
  motion?: string;
  /** true per le varianti a rotazione: i livelli partono tutti da 0,0 e si posizionano con le trasformazioni */
  stackedByTransform?: boolean;
  label?: string;
  decorative?: boolean;
  style?: CSSProperties;
  className?: string;
};

export function QGAnimatedMark({
  size = 48,
  motion = "",
  stackedByTransform = false,
  label = "Caricamento",
  decorative = false,
  style,
  className = "",
}: MarkProps) {
  return (
    <svg
      className={`qg-mark ${motion} ${className}`.trim()}
      width={(size * W) / H}
      height={size}
      viewBox={`0 0 ${W} ${H}`}
      style={style}
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
    >
      {LAYERS.map((l) => (
        <rect
          key={l.cls}
          className={l.cls}
          x={stackedByTransform ? 0 : l.x}
          y={stackedByTransform ? 0 : l.y}
          width={230}
          height={70}
          rx={35}
        />
      ))}
    </svg>
  );
}

/** 1. Caricamento generico */
export const QGLoader = ({ size = 48, label = "Caricamento" }: { size?: number; label?: string }) => (
  <span role="status" style={{ display: "inline-grid", placeItems: "center" }}>
    <QGAnimatedMark size={size} motion="qg-loader" label={label} />
  </span>
);

/** 2. Ricaricamento / sincronizzazione */
export const QGRefresh = ({ size = 48, label = "Aggiornamento in corso" }: { size?: number; label?: string }) => (
  <span role="status" style={{ display: "inline-grid", placeItems: "center" }}>
    <QGAnimatedMark size={size} motion="qg-refresh" stackedByTransform label={label} />
  </span>
);

/** 3. Pull to refresh: progress 0→1 mentre si trascina, refreshing=true dopo il rilascio */
export const QGPullRefresh = ({ progress, refreshing, size = 36 }: { progress: number; refreshing: boolean; size?: number }) => (
  <QGAnimatedMark
    size={size}
    motion={`qg-pull${refreshing ? " is-refreshing" : ""}`}
    stackedByTransform
    label={refreshing ? "Aggiornamento in corso" : "Trascina per aggiornare"}
    style={{ ["--p" as string]: Math.max(0, Math.min(1, progress)) }}
  />
);

/** 4. Splash di avvio a schermo intero: mostralo finché `ready` è false, poi esce in dissolvenza */
export function QGSplash({ ready, minMs = 1400 }: { ready: boolean; minMs?: number }) {
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);
  const start = useRef(performance.now());
  useEffect(() => {
    if (!ready) return;
    const wait = Math.max(0, minMs - (performance.now() - start.current));
    const t1 = setTimeout(() => setLeaving(true), wait);
    const t2 = setTimeout(() => setGone(true), wait + 450);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [ready, minMs]);
  if (gone) return null;
  return (
    <div className={`qg-splash-screen${leaving ? " is-leaving" : ""}`} role="status" aria-label="Avvio di QG">
      <div className="qg-splash">
        <QGAnimatedMark size={72} decorative />
        <span className="qg-splash-name" style={{ fontWeight: 600, fontSize: 22, color: "var(--qg-text)" }}>
          Quartier Generale
        </span>
      </div>
    </div>
  );
}

/** 5. Salvataggio in corso, da mettere accanto al testo */
export const QGSaving = ({ children = "Salvataggio…" }: { children?: ReactNode }) => (
  <span role="status" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
    <span className="qg-saving" aria-hidden="true"><i /><i /><i /></span>
    {children}
  </span>
);

/** 6. Salvato. Cambia `playKey` (es. un contatore) per riprodurla di nuovo */
export const QGSuccess = ({ size = 48, playKey = 0 }: { size?: number; playKey?: number }) => (
  <span key={playKey} className="qg-success" role="status" aria-label="Salvato" style={{ display: "inline-flex", alignItems: "center", gap: size * 0.2 }}>
    <QGAnimatedMark size={size} decorative />
    <svg className="qg-check" width={size * 0.6} height={size * 0.6} viewBox="0 0 40 40" aria-hidden="true">
      <path d="M8 21 l8 8 l16 -18" />
    </svg>
  </span>
);

/** 7. Errore: trema con alone rosso, livello alto rosso e badge rosso con la X. Cambia `playKey` per riprodurla */
export const QGError = ({ size = 48, playKey = 0, label = "Errore" }: { size?: number; playKey?: number; label?: string }) => (
  <span key={playKey} className="qg-failed" role="alert" aria-label={label} style={{ display: "inline-flex", alignItems: "center", gap: size * 0.2 }}>
    <QGAnimatedMark size={size} decorative />
    <svg className="qg-xmark" width={size * 0.6} height={size * 0.6} viewBox="0 0 40 40" aria-hidden="true">
      <path d="M13 13l14 14" />
      <path d="M27 13L13 27" />
    </svg>
  </span>
);

/** 8. Stato vuoto */
export const QGEmpty = ({ title, children, size = 64 }: { title: string; children?: ReactNode; size?: number }) => (
  <div style={{ display: "grid", justifyItems: "center", gap: 12, padding: 32, textAlign: "center" }}>
    <QGAnimatedMark size={size} motion="qg-idle" decorative />
    <p style={{ margin: 0, fontWeight: 600, color: "var(--qg-text)" }}>{title}</p>
    {children && <div style={{ color: "var(--qg-text-muted)" }}>{children}</div>}
  </div>
);

/** 9. Upload sul drive: value da 0 a 100 */
export const QGUpload = ({ value, label }: { value: number; label?: string }) => (
  <div
    className="qg-upload"
    role="progressbar"
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={Math.round(value)}
    aria-label={label ?? "Caricamento sul drive"}
    style={{ ["--v" as string]: Math.max(0, Math.min(100, value)) }}
  >
    <div /><div /><div />
  </div>
);

/** 10. Barra in cima alla pagina durante il cambio di sezione */
export const QGTopProgress = ({ active }: { active: boolean }) =>
  active ? <div className="qg-topbar" role="progressbar" aria-label="Caricamento della pagina" /> : null;

/** 11. Skeleton di una card. Avvolgi la lista vera in <div className="qg-stagger"> per l'entrata a cascata */
export const QGSkeleton = ({ rows = 3 }: { rows?: number }) => (
  <div aria-busy="true" aria-label="Caricamento dei contenuti" style={{ display: "grid", gap: 10 }}>
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} style={{ display: "flex", gap: 12, alignItems: "center", padding: 12, borderRadius: 12, background: "var(--qg-surface)" }}>
        <div className="qg-skel" style={{ width: 36, height: 36, borderRadius: 10, flex: "none" }} />
        <div style={{ flex: 1, display: "grid", gap: 8 }}>
          <div className="qg-skel" style={{ height: 12, width: "70%" }} />
          <div className="qg-skel" style={{ height: 10, width: "40%" }} />
        </div>
      </div>
    ))}
  </div>
);
