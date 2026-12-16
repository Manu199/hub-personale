import { LayoutGrid, Loader2, LogOut, Search } from 'lucide-react';
import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { APP_NAME } from '@qg/shared';
import { QGLogo } from '@/components/qg-logo';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useLogout } from '@/features/auth/api';
import { cn } from '@/lib/utils';
import { UploadPanel } from '@/features/drive/upload-panel';
import { PlayerBar } from '@/features/music/player-bar';
import { PlayerProvider } from '@/features/music/player';
import { usePlayer } from '@/features/music/player-context';
import { openCommandPalette, paletteShortcutLabel } from '@/lib/command-palette';
import { useLiveConnection } from '@/lib/live';
import { CommandPalette } from './command-palette';
import { NAV_ITEMS } from './nav-items';
import { OfflineBanner } from './offline-banner';
import { PrivacyToggle, ShakeToHide } from './privacy-controls';
import { KeyboardShortcuts } from './shortcuts';
import { ThemeToggle } from './theme-toggle';

/**
 * Layout for every logged-in page: sidebar on desktop (md and up), bottom tab bar on phones.
 * The music player lives here, so songs keep playing from page to page.
 */
export function AppShell() {
  return (
    <PlayerProvider>
      <Shell />
    </PlayerProvider>
  );
}

function Shell() {
  // One live connection (SSE) for the whole app: prices now, more later.
  useLiveConnection();
  const playerVisible = usePlayer().current !== null;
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
          className={cn(
            'mx-auto w-full max-w-5xl flex-1 px-4 pt-4 md:px-8 md:pt-8',
            playerVisible
              ? 'pb-[calc(10rem+env(safe-area-inset-bottom))] md:pb-28'
              : 'pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-8',
          )}
        >
          <Outlet />
        </main>
      </div>
      <BottomNav />
      <PlayerBar />
      <UploadPanel />
      <KeyboardShortcuts />
      <CommandPalette />
      <ShakeToHide />
    </div>
  );
}

function Logo() {
  return (
    <NavLink
      to="/"
      className="inline-flex rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      aria-label={APP_NAME}
    >
      <QGLogo />
    </NavLink>
  );
}

function Sidebar() {
  const logout = useLogout();
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r bg-sidebar px-3 py-4 md:flex">
      <div className="px-2 pb-4">
        <Logo />
      </div>
      <button
        type="button"
        onClick={openCommandPalette}
        className="mb-4 flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <Search className="size-4" aria-hidden />
        <span className="flex-1 text-left">Cerca…</span>
        <kbd
          className="rounded border px-1 text-xs"
          aria-label={`Scorciatoia ${paletteShortcutLabel()}`}
        >
          {paletteShortcutLabel()}
        </kbd>
      </button>
      <nav
        aria-label="Sezioni"
        className="scrollbar-none -mx-1 min-h-0 flex-1 overflow-y-auto px-1 py-0.5"
      >
        <ul className="space-y-0.5">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end, startsGroup }) => (
            <li key={to} className={cn(startsGroup && 'pt-4')}>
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
        <div className="flex items-center justify-between gap-2">
          <ThemeToggle />
          <PrivacyToggle />
        </div>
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
      <div className="flex h-12 items-center justify-between px-4">
        <Logo />
        <div className="flex items-center gap-1">
          <PrivacyToggle />
          <Button variant="ghost" size="icon" aria-label="Cerca" onClick={openCommandPalette}>
            <Search aria-hidden />
          </Button>
        </div>
      </div>
    </header>
  );
}

function BottomNav() {
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const others = NAV_ITEMS.filter((item) => !item.bottomBar);
  const otherActive = others.some((item) => location.pathname.startsWith(item.to));
  const itemClass = (active: boolean) =>
    cn(
      'flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors',
      'focus-visible:bg-accent focus-visible:outline-none',
      active ? 'text-primary' : 'text-muted-foreground',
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
          <button
            type="button"
            className={itemClass(otherActive)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            onClick={() => {
              setMoreOpen(true);
            }}
          >
            <LayoutGrid className="size-5" aria-hidden />
            Altro
          </button>
        </li>
      </ul>
      <MoreSheet open={moreOpen} onOpenChange={setMoreOpen} />
    </nav>
  );
}

/** "Altro" on phones: every other section as a big tile, plus theme and logout (no sidebar there). */
function MoreSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const logout = useLogout();
  const others = NAV_ITEMS.filter((item) => !item.bottomBar);
  const close = () => {
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-auto bottom-0 left-0 max-h-[85dvh] max-w-none translate-x-0 translate-y-0 gap-5 overflow-y-auto rounded-t-2xl rounded-b-none px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] data-open:zoom-in-100 data-open:slide-in-from-bottom-8 data-closed:zoom-out-100 data-closed:slide-out-to-bottom-8 sm:max-w-none md:hidden">
        <div className="mx-auto h-1 w-10 rounded-full bg-muted-foreground/40" aria-hidden />
        <DialogHeader>
          <DialogTitle>Altre sezioni</DialogTitle>
          <DialogDescription className="sr-only">
            Le sezioni che non stanno nella barra in basso, il tema e l&apos;uscita.
          </DialogDescription>
        </DialogHeader>
        <ul className="grid grid-cols-3 gap-2">
          {others.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end ?? false}
                onClick={close}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-xl border bg-card px-1 text-center text-sm font-medium transition-colors',
                    'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:bg-accent',
                    isActive ? 'border-primary text-primary' : 'text-foreground',
                  )
                }
              >
                <Icon className="size-6" aria-hidden />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between gap-2 border-t pt-4">
          <ThemeToggle />
          <Button
            variant="outline"
            onClick={() => {
              logout.mutate();
            }}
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
      </DialogContent>
    </Dialog>
  );
}
