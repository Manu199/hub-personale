import {
  CalendarDays,
  Home,
  ListChecks,
  NotebookPen,
  Settings,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Second key of the "g + key" shortcut. */
  shortcut: string;
  /** Match only the exact path (the Home would otherwise match everything). */
  end?: boolean;
}

/** Main sections. Each module adds its entry here when it ships. */
export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Oggi', icon: Home, shortcut: 'o', end: true },
  { to: '/diario', label: 'Diario', icon: NotebookPen, shortcut: 'd' },
  { to: '/calendario', label: 'Calendario', icon: CalendarDays, shortcut: 'c' },
  { to: '/attivita', label: 'Attività', icon: ListChecks, shortcut: 't' },
  { to: '/impostazioni', label: 'Impostazioni', icon: Settings, shortcut: 'i' },
];
