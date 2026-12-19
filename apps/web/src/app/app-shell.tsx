import {
  LayoutGrid,
  LogOut,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun,
} from 'lucide-react';
import { useCallback, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigation } from 'react-router';
import { APP_NAME } from '@qg/shared';
import { QGLogo, QGMark } from '@/components/qg-logo';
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
import { QGTopProgress } from '@/components/qg-motion';
import { IconSwap, MotionProvider, PageTransition, SelectionIndicator } from '@/lib/motion';
import { useDragToClose } from '@/lib/drag-to-close';
import { usePageReloads, useReloadOnReselect } from '@/lib/page-reload';
import { toggleSidebar, useSidebarCollapsed } from '@/lib/sidebar';
import { CommandPalette } from './command-palette';
import { NAV_ITEMS } from './nav-items';
import { OfflineBanner } from './offline-banner';
import { PrivacyToggle, ShakeToHide } from './privacy-controls';
import { KeyboardShortcuts } from './shortcuts';
import { useTheme } from './theme-context';
import { ThemeToggle } from './theme-toggle';
import { QGSaving } from '@/components/qg-motion';

/**
 * Layout for every logged-in page: sidebar on desktop (md and up), bottom tab bar on phones.
 * The music player lives here, so songs keep playing from page to page.
 */
export function AppShell() {
  return (
    <PlayerProvider>
      <MotionProvider>
        <Shell />
      </MotionProvider>
    </PlayerProvider>
  );
}

function Shell() {
  // One live connection (SSE) for the whole app: prices now, more later.
  useLiveConnection();
  const playerVisible = usePlayer().current !== null;
  // One animation per section: moving inside a section (an entry, a symbol) keeps the page.
  const section = useLocation().pathname.split('/')[1] ?? '';
  const navigation = useNavigation();
  const reloads = usePageReloads();
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:shadow"
      >
        Vai al contenuto
      </a>
      <QGTopProgress active={navigation.state !== 'idle'} />
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <OfflineBanner />
        <MobileHeader />
        <main
          id="main"
          className={cn(
            '@container mx-auto w-full max-w-6xl flex-1 px-4 pt-4 md:px-8 md:pt-8 xl:px-10',
            playerVisible
              ? 'pb-[calc(10rem+env(safe-area-inset-bottom))] md:pb-28'
              : 'pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-8',
          )}
        >
          <PageTransition pageKey={section} reloadKey={reloads}>
            <Outlet />
          </PageTransition>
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

function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <NavLink
      to="/"
      className="inline-flex rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      aria-label={APP_NAME}
    >
      {compact ? <QGMark size={22} /> : <QGLogo />}
    </NavLink>
  );
}

/**
 * Desktop sidebar (a macOS-style source list): sections grouped under headings, the selected one
 * highlighted, the "g + key" shortcut shown on hover. It can shrink to icons only (button or the
 * `[` key) to leave more room to the page; the choice is remembered.
 */
function Sidebar() {
  const logout = useLogout();
  const reloadOnReselect = useReloadOnReselect();
  const collapsed = useSidebarCollapsed();
  const toggleLabel = collapsed ? 'Espandi la barra laterale' : 'Riduci la barra laterale';
  return (
    <aside
      data-collapsed={collapsed || undefined}
      className={cn(
        'sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-sidebar py-4 transition-[width] duration-200 md:flex',
        collapsed ? 'w-16 px-2' : 'w-60 px-3',
      )}
    >
      <div
        className={cn(
          'flex items-center pb-4',
          collapsed ? 'flex-col gap-3' : 'justify-between gap-2 px-2',
        )}
      >
        <Logo compact={collapsed} />
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          aria-label={toggleLabel}
          title={`${toggleLabel} ( [ )`}
          aria-expanded={!collapsed}
          onClick={toggleSidebar}
        >
          <IconSwap swapKey={collapsed ? 'open' : 'close'}>
            {collapsed ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
          </IconSwap>
        </Button>
      </div>
      <button
        type="button"
        onClick={openCommandPalette}
        aria-label={collapsed ? `Cerca (${paletteShortcutLabel()})` : undefined}
        title={collapsed ? `Cerca (${paletteShortcutLabel()})` : undefined}
        className={cn(
          'mb-4 flex items-center gap-2 rounded-lg border bg-background text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
          collapsed ? 'size-10 justify-center self-center' : 'px-3 py-2',
        )}
      >
        <Search className="size-4" aria-hidden />
        {!collapsed && (
          <>
            <span className="flex-1 text-left">Cerca…</span>
            <kbd
              className="rounded border px-1 text-xs"
              aria-label={`Scorciatoia ${paletteShortcutLabel()}`}
            >
              {paletteShortcutLabel()}
            </kbd>
          </>
        )}
      </button>
      <nav
        aria-label="Sezioni"
        className="scrollbar-none -mx-1 min-h-0 flex-1 overflow-y-auto px-1 py-0.5"
      >
        <ul className="space-y-0.5">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end, group, shortcut }) => (
            <li key={to}>
              {group &&
                (collapsed ? (
                  <div className="mx-2 my-2 border-t" aria-hidden />
                ) : (
                  <div className="px-3 pt-5 pb-1.5 text-xs font-medium text-muted-foreground">
                    {group}
                  </div>
                ))}
              <NavLink
                to={to}
                end={end ?? false}
                onClick={reloadOnReselect(to)}
                aria-label={collapsed ? label : undefined}
                title={collapsed ? `${label} (g ${shortcut})` : undefined}
                className={({ isActive }) =>
                  cn(
                    'group/nav relative isolate flex items-center gap-3 rounded-lg text-sm font-medium transition-colors',
                    'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    collapsed ? 'size-9 justify-center' : 'px-3 py-2',
                    isActive
                      ? 'text-sidebar-accent-foreground'
                      : 'text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <SelectionIndicator
                        layoutId="sidebar-active"
                        className="rounded-lg bg-sidebar-accent"
                      />
                    )}
                    <Icon
                      className="size-4 shrink-0 transition-transform duration-200 group-hover/nav:scale-115 group-active/nav:scale-95"
                      aria-hidden
                    />
                    {!collapsed && (
                      <>
                        <span className="flex-1">{label}</span>
                        <kbd
                          className="hidden rounded border bg-background px-1 font-sans text-xs text-muted-foreground group-hover/nav:inline group-focus-visible/nav:inline"
                          aria-hidden
                        >
                          g {shortcut}
                        </kbd>
                      </>
                    )}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className={cn('space-y-3 border-t pt-4', collapsed ? 'px-0' : 'px-1')}>
        <div className={cn('flex items-center gap-2', collapsed ? 'flex-col' : 'justify-between')}>
          {collapsed ? <ThemeCycle /> : <ThemeToggle />}
          <PrivacyToggle />
        </div>
        <Button
          variant="ghost"
          size={collapsed ? 'icon' : 'default'}
          className={cn(
            'text-muted-foreground',
            collapsed ? 'mx-auto flex' : 'w-full justify-start',
          )}
          aria-label={collapsed ? 'Esci' : undefined}
          title={collapsed ? 'Esci' : undefined}
          onClick={() => logout.mutate()}
          disabled={logout.isPending}
        >
          {logout.isPending ? <QGSaving /> : <LogOut aria-hidden />}
          {!collapsed && 'Esci'}
        </Button>
      </div>
    </aside>
  );
}

const THEME_STEPS = [
  { value: 'light', label: 'Tema chiaro', icon: Sun },
  { value: 'dark', label: 'Tema scuro', icon: Moon },
  { value: 'system', label: 'Tema automatico', icon: Monitor },
] as const;

/** Compact sidebar: one button that moves through light, dark and automatic. */
function ThemeCycle() {
  const { preference, setPreference } = useTheme();
  const index = Math.max(
    0,
    THEME_STEPS.findIndex((step) => step.value === preference),
  );
  const current = THEME_STEPS[index] ?? THEME_STEPS[0];
  const next = THEME_STEPS[(index + 1) % THEME_STEPS.length] ?? THEME_STEPS[0];
  const label = `${current.label}: passa a ${next.label.toLowerCase()}`;
  const Icon = current.icon;
  return (
    <Button
      variant="ghost"
      size="icon"
      className="text-muted-foreground"
      aria-label={label}
      title={label}
      onClick={() => setPreference(next.value)}
    >
      <IconSwap swapKey={current.value}>
        <Icon aria-hidden />
      </IconSwap>
    </Button>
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
  const reloadOnReselect = useReloadOnReselect();
  const others = NAV_ITEMS.filter((item) => !item.bottomBar);
  const otherActive = others.some((item) => location.pathname.startsWith(item.to));
  const itemClass = (active: boolean) =>
    cn(
      'relative isolate flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors',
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
            <NavLink
              to={to}
              end={end ?? false}
              onClick={reloadOnReselect(to)}
              className={({ isActive }) => itemClass(isActive)}
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <SelectionIndicator
                      layoutId="bottom-nav-active"
                      className="top-0 bottom-auto mx-auto h-0.5 w-8 rounded-full bg-primary"
                    />
                  )}
                  <Icon className="size-5" aria-hidden />
                  {label}
                </>
              )}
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
  const close = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);
  const dragRef = useDragToClose(close);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        ref={dragRef}
        className="top-auto bottom-0 left-0 max-h-[85dvh] max-w-none translate-x-0 translate-y-0 gap-5 overflow-y-auto rounded-t-2xl rounded-b-none px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] data-open:zoom-in-100 data-open:slide-in-from-bottom-8 data-closed:zoom-out-100 data-closed:slide-out-to-bottom-8 sm:max-w-none md:hidden"
      >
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
            {logout.isPending ? <QGSaving /> : <LogOut aria-hidden />}
            Esci
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
