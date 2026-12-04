/** Opens the Ctrl+K palette from anywhere (search buttons in the sidebar and mobile header). */
export const OPEN_PALETTE_EVENT = 'qg:open-palette';

export function openCommandPalette(): void {
  window.dispatchEvent(new Event(OPEN_PALETTE_EVENT));
}

/** Lower-case, without accents: "Attività" matches "attivita". */
export function foldText(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** "Ctrl K" on Windows/Linux, "⌘ K" on Apple devices. */
export function paletteShortcutLabel(): string {
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘ K' : 'Ctrl K';
}
