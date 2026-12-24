import { useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { errorMessage } from './api';
import { motionOff } from './qg-motion';

/**
 * 32. «Annulla» after a deletion, in place of a confirmation window: a bar rises from the bottom
 * and a line shortens for the time left (kit, brand/motion/qg-motion-3.js).
 */

const SECONDS = 5;

let close: ((undone: boolean) => void) | null = null;

/** Shows the bar; resolves to true when the user takes the action back. */
export function qgUndo(text: string): Promise<boolean> {
  // One bar at a time: the previous action is now final.
  close?.(false);
  return new Promise((resolve) => {
    const bar = document.createElement('div');
    bar.className = 'qg-undo';
    bar.setAttribute('role', 'status');
    bar.style.setProperty('--t', `${String(SECONDS)}s`);
    const label = document.createElement('span');
    label.textContent = text;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Annulla';
    bar.append(label, button);
    document.body.append(bar);

    const finish = (undone: boolean) => {
      if (close !== finish) return;
      close = null;
      clearTimeout(timer);
      if (motionOff()) bar.remove();
      else {
        bar.classList.add('is-leaving');
        setTimeout(() => {
          bar.remove();
        }, 250);
      }
      resolve(undone);
    };
    const timer = setTimeout(finish, SECONDS * 1000, false);
    button.addEventListener('click', () => {
      finish(true);
    });
    close = finish;
  });
}

// Leaving the app (or locking the phone) does not lose the deletion: it is sent right away.
const settle = () => {
  if (document.visibilityState === 'hidden') close?.(false);
};
document.addEventListener('visibilitychange', settle);
window.addEventListener('pagehide', () => close?.(false));

/** Rows hidden while their deletion can still be taken back. */
let pending: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

function setPending(key: string, on: boolean): void {
  const next = new Set(pending);
  if (on) next.add(key);
  else next.delete(key);
  pending = next;
  for (const listener of listeners) listener();
}

export function usePendingDeletes(): ReadonlySet<string> {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => pending,
  );
}

/**
 * Deletes something that cannot be restored: its row closes (`usePendingDeletes` has `key`), and
 * `run` starts only when the time to take it back is over. Resolves to true when the thing is still
 * there (taken back, or the deletion failed).
 */
export async function deleteWithUndo(
  key: string,
  text: string,
  run: () => Promise<unknown>,
): Promise<boolean> {
  setPending(key, true);
  try {
    if (await qgUndo(text)) return true;
    await run();
    return false;
  } catch (error) {
    toast.error(errorMessage(error));
    return true;
  } finally {
    setPending(key, false);
  }
}

/** For what is already done and can be reverted (trash, completed to-do): offers to take it back;
 * resolves to true when it was. */
export async function offerUndo(text: string, revert: () => Promise<unknown>): Promise<boolean> {
  if (!(await qgUndo(text))) return false;
  try {
    await revert();
    return true;
  } catch (error) {
    toast.error(errorMessage(error));
    return false;
  }
}
