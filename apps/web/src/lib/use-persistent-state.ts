import { useState } from 'react';

function read<T>(key: string, fallback: T, isValid: (value: unknown) => boolean): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return isValid(parsed) ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * useState remembered in localStorage (per-device view preferences such as the calendar view).
 * Unreadable or invalid stored values fall back to the default; storage errors are ignored.
 */
export function usePersistentState<T>(
  key: string,
  fallback: T,
  isValid: (value: unknown) => boolean,
): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => read(key, fallback, isValid));
  const update = (next: T) => {
    setValue(next);
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Private mode or quota: the preference simply is not remembered.
    }
  };
  return [value, update];
}
