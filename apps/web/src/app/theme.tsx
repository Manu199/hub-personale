import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { qgThemeReveal } from '@/lib/qg-motion';
import { THEME_STORAGE_KEY, ThemeContext, type ThemePreference } from './theme-context';

function readPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === 'light' || stored === 'sand' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}

/**
 * Same job as public/theme-init.js: no attribute means «Automatico» (the CSS follows the system),
 * and the browser bar colour follows the choice through the `media` of its <meta> tags (one per theme;
 * «Automatico» never shows the sand one).
 */
function applyTheme(preference: ThemePreference) {
  const root = document.documentElement;
  if (preference === 'system') delete root.dataset.theme;
  else root.dataset.theme = preference;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[data-scheme]')) {
    const scheme = meta.dataset.scheme ?? 'light';
    meta.media =
      preference === scheme
        ? 'all'
        : preference === 'system' && scheme !== 'sand'
          ? `(prefers-color-scheme: ${scheme})`
          : 'not all';
  }
}

type Point = Parameters<typeof qgThemeReveal>[1];

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(readPreference);
  const [systemDark, setSystemDark] = useState(() => darkQuery().matches);

  useEffect(() => {
    const query = darkQuery();
    const onChange = (event: MediaQueryListEvent) => {
      setSystemDark(event.matches);
    };
    query.addEventListener('change', onChange);
    return () => {
      query.removeEventListener('change', onChange);
    };
  }, []);

  const resolved = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;

  // Layout effect: components that read the colours in their own effects (the price chart) must
  // already find the new theme applied.
  useLayoutEffect(() => {
    applyTheme(preference);
  }, [preference]);

  const setPreference = useCallback((next: ThemePreference, at?: Point) => {
    // The new theme opens as a circle from the touched point.
    qgThemeReveal(() => {
      setPreferenceState(next);
    }, at);
    try {
      if (next === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
      else localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage disabled (private mode): the choice still applies for this visit.
    }
  }, []);

  const value = useMemo(
    () => ({ preference, resolved, setPreference }),
    [preference, resolved, setPreference],
  );
  return <ThemeContext value={value}>{children}</ThemeContext>;
}
