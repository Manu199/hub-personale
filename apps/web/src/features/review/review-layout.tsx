import { NavLink, Outlet } from 'react-router';
import { cn } from '@/lib/utils';

const SECTIONS = [
  { to: '/ripasso', label: 'Ripasso', end: true },
  { to: '/ripasso/schede', label: 'Schede', end: false },
  { to: '/ripasso/statistiche', label: 'Statistiche', end: false },
] as const;

export function ReviewLayout() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Ripasso</h1>
      <nav aria-label="Sezioni del ripasso">
        <ul className="flex w-max gap-1 rounded-lg bg-muted p-1">
          {SECTIONS.map((section) => (
            <li key={section.to}>
              <NavLink
                to={section.to}
                end={section.end}
                className={({ isActive }) =>
                  cn(
                    'block rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors',
                    'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    isActive
                      ? 'bg-card text-foreground shadow-sm dark:bg-background'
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
