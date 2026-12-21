import { MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core';
import { lockGestures } from './tabs';

/**
 * Hold for a moment to pick something up (Home cards, the markets list): a tap still opens
 * links and a swipe still scrolls.
 */
export function useHoldToDragSensors() {
  return useSensors(
    useSensor(MouseSensor, { activationConstraint: { delay: 300, tolerance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 400, tolerance: 8 } }),
  );
}

/** A drag starts: tab swipe and pull to refresh stop, and the phone gives a short buzz. */
export function dragStarted(): void {
  lockGestures(true);
  if ('vibrate' in navigator) navigator.vibrate(10);
}

/**
 * A drag ends: gestures come back, and the click the mouse fires on release is swallowed, so
 * dropping a card that holds a link does not open it.
 */
export function dragEnded(): void {
  lockGestures(false);
  const swallow = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => {
    window.removeEventListener('click', swallow, { capture: true });
  }, 300);
}
