import { useSyncExternalStore } from 'react';

/** How books are read on this device: paper pages to turn, or a plain column to scroll. */
export type ReadingMode = 'book' | 'plain';

const KEY = 'qg.books.mode';
const listeners = new Set<() => void>();

function read(): ReadingMode {
  try {
    return localStorage.getItem(KEY) === 'plain' ? 'plain' : 'book';
  } catch {
    return 'book';
  }
}

let mode = read();

export function setReadingMode(next: ReadingMode): void {
  mode = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // Not remembered, still applied.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useReadingMode(): ReadingMode {
  return useSyncExternalStore(subscribe, () => mode);
}
