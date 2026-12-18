import { useSyncExternalStore } from 'react';

const KEY = 'qg.sidebar.collapsed';
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved !== null) return saved === '1';
  } catch {
    // Storage blocked: fall back to the screen size.
  }
  // Without a choice, narrow screens (tablets) start with the compact sidebar.
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches;
}

let collapsed = typeof window === 'undefined' ? false : read();

/** Shows the sidebar as icons only (or back to full width); the choice is remembered. */
export function toggleSidebar(): void {
  collapsed = !collapsed;
  try {
    localStorage.setItem(KEY, collapsed ? '1' : '0');
  } catch {
    // Not remembered, still applied.
  }
  for (const listener of listeners) listener();
}

export function useSidebarCollapsed(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => collapsed,
    () => false,
  );
}
