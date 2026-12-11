import { NavLink, Outlet } from 'react-router';
import { cn } from '@/lib/utils';

const SECTIONS = [
  { to: 'sicurezza', label: 'Sicurezza' },
  { to: 'dispositivi', label: 'Dispositivi' },
  { to: 'accessi', label: 'Registro accessi' },
  { to: 'notifiche', label: 'Notifiche' },
  { to: 'riepilogo', label: 'Riepilogo del mattino' },
  { to: 'calendario', label: 'Feed calendario' },
  { to: 'cattura', label: 'Cattura esterna' },
  { to: 'home', label: 'Home' },
  { to: 'ripasso', label: 'Ripasso' },
  { to: 'backup', label: 'Backup' },
  { to: 'privacy', label: 'Privacy' },
  { to: 'aspetto', label: 'Aspetto' },
  { to: 'sistema', label: 'Sistema' },
] as const;

export function SettingsLayout() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Impostazioni</h1>
      <nav
        aria-label="Sezioni delle impostazioni"
        className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0"
      >
        <ul className="flex w-max gap-1 rounded-lg bg-muted p-1">
          {SECTIONS.map((section) => (
            <li key={section.to}>
              <NavLink
                to={section.to}
                className={({ isActive }) =>
                  cn(
                    'block rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors',
                    'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    isActive
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                }
              >
                {section.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </div>
  );
}
