import {
  BookMarked,
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
  CloudSun,
  GraduationCap,
  HardDrive,
  Home,
  Lightbulb,
  LineChart,
  ListChecks,
  Music,
  NotebookPen,
  Repeat,
  Server,
  Settings,
  Wallet,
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
  /** Shown in the phone's bottom bar; the others are under "Altro". */
  bottomBar?: boolean;
  /** First of a group: the sidebar shows this heading above it. */
  group?: string;
}

/** Main sections. Each module adds its entry here when it ships. */
export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Oggi', icon: Home, shortcut: 'o', end: true, bottomBar: true },
  {
    to: '/diario',
    label: 'Diario',
    icon: NotebookPen,
    shortcut: 'd',
    bottomBar: true,
    group: 'Organizza',
  },
  { to: '/calendario', label: 'Calendario', icon: CalendarDays, shortcut: 'c', bottomBar: true },
  { to: '/attivita', label: 'Attività', icon: ListChecks, shortcut: 't', bottomBar: true },
  { to: '/abitudini', label: 'Abitudini', icon: Repeat, shortcut: 'a' },
  { to: '/ripasso', label: 'Ripasso', icon: GraduationCap, shortcut: 'r' },
  {
    to: '/drive',
    label: 'Drive',
    icon: HardDrive,
    shortcut: 'f',
    group: 'Strumenti',
  },
  { to: '/mercati', label: 'Mercati', icon: LineChart, shortcut: 'm' },
  { to: '/musica', label: 'Musica', icon: Music, shortcut: 'u' },
  { to: '/libri', label: 'Libri', icon: BookOpen, shortcut: 'b' },
  { to: '/curiosita', label: 'Curiosità', icon: Lightbulb, shortcut: 'q' },
  { to: '/segnalibri', label: 'Segnalibri', icon: BookMarked, shortcut: 'l' },
  { to: '/spese', label: 'Spese', icon: Wallet, shortcut: 's' },
  { to: '/lavoro', label: 'Lavoro', icon: BriefcaseBusiness, shortcut: 'w' },
  { to: '/meteo', label: 'Meteo', icon: CloudSun, shortcut: 'e' },
  { to: '/homelab', label: 'Homelab', icon: Server, shortcut: 'h' },
  { to: '/impostazioni', label: 'Impostazioni', icon: Settings, shortcut: 'i', group: 'Sistema' },
];
