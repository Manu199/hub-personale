import { useSyncExternalStore } from 'react';
import type { HomeData, HomeWidget } from '@qg/shared';

const KEY = 'qg.home.profile';
const listeners = new Set<() => void>();

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

let profile = read();

/** Which Home layout this device shows: null = the main one. Remembered on the device. */
export function setDeviceProfile(id: string | null): void {
  profile = id;
  try {
    if (id === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, id);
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

export function useDeviceProfile(): string | null {
  return useSyncExternalStore(subscribe, () => profile);
}

/** The boxes of a layout; a profile deleted from another device falls back to the main one. */
export function profileWidgets(
  home: Pick<HomeData, 'widgets' | 'profiles'>,
  id: string | null,
): HomeWidget[] {
  return home.profiles.find((item) => item.id === id)?.widgets ?? home.widgets;
}

/** The layout's list with the visible cards in a new order; hidden ones keep their place. */
export function withOrder(all: HomeWidget[], order: HomeWidget['id'][]): HomeWidget[] {
  const byId = new Map(all.map((widget) => [widget.id, widget]));
  let next = 0;
  return all.map((widget) => {
    if (!widget.visible) return widget;
    const id = order[next];
    next += 1;
    return (id && byId.get(id)) ?? widget;
  });
}
