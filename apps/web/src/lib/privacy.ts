import { useSyncExternalStore } from 'react';

/**
 * Privacy mode: hides money and other sensitive numbers (portfolio, expenses, work hours) when
 * someone else can see the screen. A per-device choice kept in localStorage, shared by every page
 * and tab; while it is on, `<html data-privacy="on">` lets CSS blur charts as well.
 */
export const PRIVACY_STORAGE_KEY = 'qg-privacy';
/** «Scuoti per nascondere»: shaking the phone toggles privacy mode. */
export const SHAKE_STORAGE_KEY = 'qg-privacy-shake';

export interface PrivacyState {
  hidden: boolean;
  shake: boolean;
}

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(key: string, value: boolean) {
  try {
    if (value) localStorage.setItem(key, '1');
    else localStorage.removeItem(key);
  } catch {
    // Storage disabled (private browsing): the choice still applies until the page is closed.
  }
}

let state: PrivacyState = { hidden: false, shake: false };
const listeners = new Set<() => void>();

function applyToDocument() {
  if (state.hidden) document.documentElement.dataset.privacy = 'on';
  else delete document.documentElement.dataset.privacy;
}

function update(next: PrivacyState) {
  if (next.hidden === state.hidden && next.shake === state.shake) return;
  state = next;
  applyToDocument();
  for (const listener of listeners) listener();
}

/** Reads the saved choice again (startup, tests, another tab changed it). */
export function loadPrivacyState() {
  update({ hidden: readFlag(PRIVACY_STORAGE_KEY), shake: readFlag(SHAKE_STORAGE_KEY) });
  applyToDocument();
}

export function getPrivacyState(): PrivacyState {
  return state;
}

export function setPrivacyHidden(hidden: boolean) {
  writeFlag(PRIVACY_STORAGE_KEY, hidden);
  update({ ...state, hidden });
}

export function togglePrivacy() {
  setPrivacyHidden(!state.hidden);
}

export function setShakeEnabled(shake: boolean) {
  writeFlag(SHAKE_STORAGE_KEY, shake);
  update({ ...state, shake });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

if (typeof window !== 'undefined') {
  loadPrivacyState();
  // Another tab of the app switched the mode: follow it.
  window.addEventListener('storage', (event) => {
    if (
      event.key === null ||
      event.key === PRIVACY_STORAGE_KEY ||
      event.key === SHAKE_STORAGE_KEY
    ) {
      loadPrivacyState();
    }
  });
}

export function usePrivacy(): PrivacyState {
  return useSyncExternalStore(subscribe, getPrivacyState, getPrivacyState);
}

/** True while sensitive values must not be shown. */
export function useSensitiveHidden(): boolean {
  return usePrivacy().hidden;
}
