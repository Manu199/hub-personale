import { createContext, use } from 'react';

/** A theme of the kit: the value of <html data-theme>. */
export type Theme = 'light' | 'sand' | 'dark';
export type ThemePreference = Theme | 'system';

/** How everything is drawn, apart from the colours: the value of <html data-style>, none = classic. */
export type Style = 'classic' | 'glass';

/** Must match public/theme-init.js, which applies the theme before React loads. */
export const THEME_STORAGE_KEY = 'qg-theme';
export const STYLE_STORAGE_KEY = 'qg-style';

export interface ThemeContextValue {
  preference: ThemePreference;
  /** The theme on screen: «Automatico» is light or dark, never sand. */
  resolved: Theme;
  /** `at`: the touched point, where the new theme starts to spread from. */
  setPreference: (preference: ThemePreference, at?: { clientX: number; clientY: number }) => void;
  /** Goes with any theme. */
  style: Style;
  setStyle: (style: Style, at?: { clientX: number; clientY: number }) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const context = use(ThemeContext);
  if (!context) throw new Error('useTheme must be used inside <ThemeProvider>');
  return context;
}
