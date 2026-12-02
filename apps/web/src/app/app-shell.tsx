import { Loader2, LogOut, MoreHorizontal } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { APP_NAME, APP_SHORT_NAME } from '@qg/shared';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useLogout } from '@/features/auth/api';
import { cn } from '@/lib/utils';
import { UploadPanel } from '@/features/drive/upload-panel';
import { useLiveConnection } from '@/lib/live';
import { NAV_ITEMS } from './nav-items';
import { OfflineBanner } from './offline-banner';
import { KeyboardShortcuts } from './shortcuts';
import { ThemeToggle } from './theme-toggle';

/**
 * Layout for every logged-in page: sidebar on desktop (md and up), bottom tab bar on phones.
 */
export function AppShell() {
  // One live connection (SSE) for the whole app: prices now, more later.
  useLiveConnection();
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:shadow"
      >
        Vai al contenuto
      </a>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <OfflineBanner />
        <MobileHeader />
        <main
          id="main"
          className="mx-auto w-full max-w-5xl flex-1 px-4 pt-4 pb-[calc(5rem+env(safe-area-inset-bottom))] md:px-8 md:py-8"
        >
          <Outlet />
        </main>
      </div>
      <BottomNav />
      <UploadPanel />
      <KeyboardShortcuts />
    </div>
  );
}

function Logo({ withName }: { withName: boolean }) {
  return (
    <NavLink to="/" className="flex items-center gap-2 font-semibold" aria-label={APP_NAME}>
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
        {APP_SHORT_NAME}
      </span>
      {withName && <span>{APP_NAME}</span>}
    </NavLink>
  );
}

function Sidebar() {
  const logout = useLogout();
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r bg-sidebar px-3 py-4 md:flex">
      <div className="px-2 pb-6">
        <Logo withName />
      </div>
      <nav aria-label="Sezioni" className="flex-1">
        <ul className="space-y-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end ?? false}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    isActive
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                      : 'text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground',
                  )
                }
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="space-y-3 border-t px-1 pt-4">
        <ThemeToggle />
        <Button
          variant="ghost"
          className="w-full justify-start text-muted-foreground"
          onClick={() => logout.mutate()}
          disabled={logout.isPending}
        >
          {logout.isPending ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <LogOut aria-hidden />
          )}
          Esci
        </Button>
      </div>
    </aside>
  );
}

function MobileHeader() {
  return (
    <header className="sticky top-0 z-20 border-b bg-background/85 pt-[env(safe-area-inset-top)] backdrop-blur md:hidden">
      <div className="flex h-12 items-center px-4">
        <Logo withName />
      </div>
    </header>
  );
}

function BottomNav() {
  const location = useLocation();
  const others = NAV_ITEMS.filter((item) => !item.bottomBar);
  const otherActive = others.some((item) => location.pathname.startsWith(item.to));
  const itemClass = (active: boolean) =>
    cn(
      'flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors',
      'focus-visible:bg-accent focus-visible:outline-none',
      active ? 'text-foreground' : 'text-muted-foreground',
    );
  return (
    <nav
      aria-label="Sezioni"
      className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="flex">
        {NAV_ITEMS.filter((item) => item.bottomBar).map(({ to, label, icon: Icon, end }) => (
          <li key={to} className="flex-1">
            <NavLink to={to} end={end ?? false} className={({ isActive }) => itemClass(isActive)}>
              <Icon className="size-5" aria-hidden />
              {label}
            </NavLink>
          </li>
        ))}
        <li className="flex-1">
          <DropdownMenu>
            <DropdownMenuTrigger className={itemClass(otherActive)}>
              <MoreHorizontal className="size-5" aria-hidden />
              Altro
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" side="top" className="w-48">
              {others.map(({ to, label, icon: Icon }) => (
                <DropdownMenuItem key={to} asChild>
                  <Link to={to}>
                    <Icon aria-hidden />
                    {label}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </li>
      </ul>
    </nav>
  );
}
