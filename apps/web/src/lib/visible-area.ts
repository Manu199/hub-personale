/**
 * Tells the CSS which part of the screen the on-screen keyboard leaves free. iOS does not
 * shrink the page when the keyboard opens: it only moves and shortens the "visual viewport", so
 * a centred dialog would end up half covered. While the keyboard is open <html> carries
 * `--qg-view-top` / `--qg-view-height`; `.qg-dialog-fit` (index.css) uses them.
 */
const KEYBOARD_MIN_PX = 120;

export function visibleArea(
  view: { height: number; offsetTop: number; scale: number },
  screenHeight: number,
): { top: number; height: number } | null {
  // A pinch zoom also makes the visual viewport smaller: that is not a keyboard.
  if (Math.abs(view.scale - 1) > 0.05) return null;
  if (screenHeight - view.height < KEYBOARD_MIN_PX) return null;
  return { top: Math.max(0, Math.round(view.offsetTop)), height: Math.round(view.height) };
}

export function watchVisibleArea(): void {
  const view = window.visualViewport;
  if (!view) return;
  const root = document.documentElement;
  const update = () => {
    const area = visibleArea(view, root.clientHeight);
    if (!area) {
      root.style.removeProperty('--qg-view-top');
      root.style.removeProperty('--qg-view-height');
      delete root.dataset.keyboard;
      return;
    }
    root.style.setProperty('--qg-view-top', `${String(area.top)}px`);
    root.style.setProperty('--qg-view-height', `${String(area.height)}px`);
    root.dataset.keyboard = 'open';
  };
  view.addEventListener('scroll', update);
  view.addEventListener('resize', () => {
    update();
    // The dialog has just become shorter: keep the field being typed in on screen.
    const field = document.activeElement;
    if (root.dataset.keyboard && field?.closest('[data-slot="dialog-content"]')) {
      field.scrollIntoView({ block: 'nearest' });
    }
  });
}
