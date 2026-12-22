import { useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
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
  { to: 'barra', label: 'Barra in basso' },
  { to: 'ripasso', label: 'Ripasso' },
  { to: 'backup', label: 'Backup' },
  { to: 'privacy', label: 'Privacy' },
  { to: 'aspetto', label: 'Aspetto' },
  { to: 'sistema', label: 'Sistema' },
] as const;

/** A side menu on large screens, a strip to swipe on smaller ones. */
export function SettingsLayout() {
  const { pathname } = useLocation();
  const strip = useRef<HTMLElement>(null);

  // The open section is always in sight, even when it sits at the end of the strip.
  useEffect(() => {
    const nav = strip.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    nav.scrollLeft = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
  }, [pathname]);

  return (
    <div className="space-y-6">
      <h1 className="qg-display">Impostazioni</h1>
      <div className="grid gap-6 lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-8">
        <nav
          ref={strip}
          aria-label="Sezioni delle impostazioni"
          data-no-swipe
          className="scrollbar-none relative -mx-4 -my-1.5 overflow-x-auto px-4 py-1.5 md:-mx-8 md:px-8 lg:sticky lg:top-8 lg:mx-0 lg:self-start lg:overflow-visible lg:px-0"
        >
          <ul className="flex w-max gap-1 rounded-lg bg-muted p-1 lg:w-auto lg:flex-col lg:gap-0.5 lg:bg-transparent lg:p-0">
            {SECTIONS.map((section) => (
              <li key={section.to}>
                <NavLink
                  to={section.to}
                  className={({ isActive }) =>
                    cn(
                      'qg-tap block rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors',
                      'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                      isActive
                        ? 'bg-card text-foreground shadow-sm lg:bg-primary-soft lg:text-sidebar-accent-foreground lg:shadow-none dark:bg-background lg:dark:bg-primary-soft'
                        : 'text-muted-foreground hover:text-foreground lg:hover:bg-accent',
                    )
                  }
                >
                  {section.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
