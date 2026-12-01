import { createContext, use } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';

/** Must match public/theme-init.js, which applies the theme before React loads. */
export const THEME_STORAGE_KEY = 'qg-theme';

export interface ThemeContextValue {
  preference: ThemePreference;
  resolved: 'light' | 'dark';
  setPreference: (preference: ThemePreference) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const context = use(ThemeContext);
  if (!context) throw new Error('useTheme must be used inside <ThemeProvider>');
  return context;
}
