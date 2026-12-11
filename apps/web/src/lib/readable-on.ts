/**
 * Text colour on a background: black or white (whichever reads better) on a "#rrggbb" chosen by
 * the user, the theme's own «on» colour on a theme colour (`var(--…)`).
 */
export function readableOn(background: string): string {
  if (!background.startsWith('#')) return 'var(--primary-foreground)';
  const value = Number.parseInt(background.slice(1), 16);
  if (Number.isNaN(value)) return '#ffffff';
  const channel = (shift: number) => {
    const c = ((value >> shift) & 0xff) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
  // Contrast with white vs with black: pick the higher.
  return 1.05 / (luminance + 0.05) >= (luminance + 0.05) / 0.05 ? '#ffffff' : '#000000';
}
