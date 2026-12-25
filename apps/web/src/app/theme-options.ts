import { Monitor, Moon, Sun, Sunset, type LucideIcon } from 'lucide-react';
import type { Style, ThemePreference } from './theme-context';

/** The themes in the order every selector shows them. */
export const THEME_OPTIONS: readonly {
  value: ThemePreference;
  label: string;
  description: string;
  icon: LucideIcon;
}[] = [
  { value: 'light', label: 'Chiaro', description: 'Sempre chiaro', icon: Sun },
  { value: 'sand', label: 'Sabbia', description: 'Caldo, riposa gli occhi', icon: Sunset },
  { value: 'dark', label: 'Scuro', description: 'Sempre scuro', icon: Moon },
  { value: 'system', label: 'Automatico', description: 'Segue il dispositivo', icon: Monitor },
];

/** The styles: each one goes with every theme. */
export const STYLE_OPTIONS: readonly { value: Style; label: string; description: string }[] = [
  { value: 'classic', label: 'Classico', description: 'Superfici piene e linee sottili' },
  { value: 'glass', label: 'Clear Glass', description: 'Vetro, capsule e schede colorate' },
];

/** "Tema sabbia": the name of an option where the context does not say «Tema». */
export const themeName = (label: string) => `Tema ${label.toLowerCase()}`;
