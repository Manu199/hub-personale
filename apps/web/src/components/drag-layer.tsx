import { DragOverlay } from '@dnd-kit/core';
import type { ComponentProps } from 'react';
import { createPortal } from 'react-dom';

/**
 * The copy that follows the finger. It is drawn in the body: inside a `.qg-page` (which has
 * `will-change: transform`) a fixed element is placed from the page's corner instead of the
 * screen's, so the copy would hang away from the finger by the height of the header.
 */
export function DragLayer(props: ComponentProps<typeof DragOverlay>) {
  return createPortal(<DragOverlay {...props} />, document.body);
}
