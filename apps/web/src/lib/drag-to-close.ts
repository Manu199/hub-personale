import { useCallback } from 'react';

const CLOSE_DISTANCE = 90;
const CLOSE_SPEED = 0.5; // px per ms

/**
 * Bottom sheets on phones: pulling the sheet down (from the top of its content) follows the
 * finger and closes it past a threshold or on a quick flick; otherwise it springs back.
 * Returns a ref callback for the sheet element.
 */
export function useDragToClose(onClose: () => void) {
  return useCallback(
    (node: HTMLElement | null) => {
      if (!node) return;
      let startY = 0;
      let lastY = 0;
      let lastTime = 0;
      let speed = 0;
      let startedAtTop = false;
      let dragging = false;

      const reset = (animate: boolean) => {
        node.style.transition = animate ? 'transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1)' : '';
        node.style.transform = '';
      };
      const onStart = (event: TouchEvent) => {
        const touch = event.touches[0];
        if (!touch || event.touches.length > 1) return;
        startY = lastY = touch.clientY;
        lastTime = event.timeStamp;
        speed = 0;
        startedAtTop = node.scrollTop <= 0;
        dragging = false;
      };
      const onMove = (event: TouchEvent) => {
        const touch = event.touches[0];
        if (!touch) return;
        const distance = touch.clientY - startY;
        if (!dragging) {
          if (!startedAtTop || node.scrollTop > 0 || distance < 6) return;
          dragging = true;
        }
        event.preventDefault();
        const elapsed = Math.max(1, event.timeStamp - lastTime);
        speed = (touch.clientY - lastY) / elapsed;
        lastY = touch.clientY;
        lastTime = event.timeStamp;
        node.style.transition = 'none';
        node.style.transform = `translateY(${String(Math.max(0, distance))}px)`;
      };
      const onEnd = () => {
        if (!dragging) return;
        dragging = false;
        if (lastY - startY > CLOSE_DISTANCE || speed > CLOSE_SPEED) {
          node.style.transition = 'transform 0.2s ease-in';
          node.style.transform = 'translateY(100%)';
          window.setTimeout(onClose, 180);
        } else {
          reset(true);
        }
      };

      node.addEventListener('touchstart', onStart, { passive: true });
      node.addEventListener('touchmove', onMove, { passive: false });
      node.addEventListener('touchend', onEnd);
      node.addEventListener('touchcancel', onEnd);
      return () => {
        node.removeEventListener('touchstart', onStart);
        node.removeEventListener('touchmove', onMove);
        node.removeEventListener('touchend', onEnd);
        node.removeEventListener('touchcancel', onEnd);
      };
    },
    [onClose],
  );
}
