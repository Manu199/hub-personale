import {
  ChevronRight,
  LayoutGrid,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Palette,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate, useNavigation } from 'react-router';
import { APP_NAME } from '@qg/shared';
import { QGLogo, QGMark } from '@/components/qg-logo';
import { Button } from '@/components/ui/button';
import { Hint, TooltipGroup } from '@/components/ui/tooltip';
import { QGBottomSheet, QGSheetGrid, QGSheetItem } from '@/components/qg-bottom-sheet';
import { useLogout } from '@/features/auth/api';
import { cn } from '@/lib/utils';
import { UploadPanel } from '@/features/drive/upload-panel';
import { PlayerBar } from '@/features/music/player-bar';
import { PlayerProvider } from '@/features/music/player';
import { usePlayer } from '@/features/music/player-context';
import { openCommandPalette, paletteShortcutLabel } from '@/lib/command-palette';
import { useLiveConnection } from '@/lib/live';
import { QGTopProgress } from '@/components/qg-motion';
import { IconSwap, MotionProvider, SelectionIndicator } from '@/lib/motion';
import { QGPageTransition, QGTabIndicator } from '@/lib/page-transition';
import { useIsMobile, useTabOrder } from '@/lib/tabs';
import { PullToRefresh } from '@/lib/pull-to-refresh';
import { usePageReloads, useReloadOnReselect } from '@/lib/page-reload';
import { toggleSidebar, useSidebarCollapsed } from '@/lib/sidebar';
import { CommandPalette } from './command-palette';
import { NAV_ITEMS } from './nav-items';
import { OfflineBanner } from './offline-banner';
import { PrivacyToggle, PrivacyGestures } from './privacy-controls';
import { KeyboardShortcuts } from './shortcuts';
import { useTheme } from './theme-context';
import { THEME_OPTIONS, themeName } from './theme-options';
import { ReviewBadge } from '@/features/review/review-badge';
import { StyleToggle, ThemeToggle } from './theme-toggle';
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
  const { pathname } = useLocation();
  // One page per section: moving inside a section (an entry, a symbol) keeps the page.
  const section = pathname.split('/')[1] ?? '';
  const navigation = useNavigation();
  const navigate = useNavigate();
  const reloads = usePageReloads();
  const pageKey = `${section}#${String(reloads)}`;
  const mobile = useIsMobile();
  const goTo = useCallback(
    (to: string | -1, options?: { replace?: boolean }) => {
      if (to === -1) void navigate(to);
      else void navigate(to, options);
    },
    [navigate],
  );
  return (
    <div className="qg-shell flex h-dvh flex-col overflow-hidden md:flex-row">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:shadow"
      >
        Vai al contenuto
      </a>
      <QGTopProgress active={navigation.state !== 'idle'} page={pageKey} />
      <Sidebar />
      <div className="qg-window relative flex min-h-0 min-w-0 flex-1 flex-col">
        <OfflineBanner />
        <MobileHeader />
        <div className="relative flex min-h-0 flex-1 flex-col">
          <PullToRefresh enabled={mobile} />
          <QGPageTransition
            pageKey={pageKey}
            pathname={pathname}
            navigate={goTo}
            renderPage={(outlet, key, leaving) => (
              <main
                id={leaving ? undefined : 'main'}
                // Its own section: with the new page's one the entrance would start again.
                data-page={key.startsWith('#') ? 'home' : key.split('#')[0]}
                className={cn(
                  'qg-page-body @container mx-auto w-full max-w-6xl px-4 pt-4 pb-(--qg-below) md:px-8 md:pt-8 xl:px-10',
                  playerVisible
                    ? '[--qg-below:calc(10rem+env(safe-area-inset-bottom))] md:[--qg-below:7rem]'
                    : '[--qg-below:calc(5rem+env(safe-area-inset-bottom))] md:[--qg-below:2rem]',
                )}
              >
                {outlet}
              </main>
            )}
          />
        </div>
      </div>
      <BottomNav />
      <PlayerBar />
      <UploadPanel />
      <KeyboardShortcuts />
      <CommandPalette />
      <PrivacyGestures />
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
        'qg-sidebar sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-sidebar py-4 transition-[width] duration-200 md:flex',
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
        className="scrollbar-none -mx-1 min-h-0 flex-1 overflow-y-auto fade-bottom px-1 pt-0.5"
      >
        <TooltipGroup>
          <ul className="space-y-0.5">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end, group, shortcut }) => (
              <li key={to}>
                {group &&
                  (collapsed ? (
                    <div className="mx-2 my-2 border-t" aria-hidden />
                  ) : (
                    <div className="px-3 pt-5 pb-1.5 text-xs font-medium text-muted-foreground [@media(height<62rem)]:pt-3 [@media(height<62rem)]:pb-1">
                      {group}
                    </div>
                  ))}
                <Hint text={collapsed ? `${label} (g ${shortcut})` : undefined}>
                  <NavLink
                    to={to}
                    end={end ?? false}
                    onClick={reloadOnReselect(to)}
                    aria-label={collapsed ? label : undefined}
                    className={({ isActive }) =>
                      cn(
                        'group/nav relative isolate flex items-center gap-3 rounded-lg text-sm font-medium transition-colors',
                        'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                        collapsed
                          ? 'size-9 justify-center'
                          : // Every section in sight on a laptop's shorter screen too.
                            'px-3 py-2 [@media(height<62rem)]:py-1',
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
                            {to === '/ripasso' && <ReviewBadge />}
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
                </Hint>
              </li>
            ))}
          </ul>
        </TooltipGroup>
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

/** Compact sidebar: one button that moves through the themes. */
function ThemeCycle() {
  const { preference, setPreference } = useTheme();
  const index = THEME_OPTIONS.findIndex((option) => option.value === preference);
  const current = THEME_OPTIONS[index];
  const next = THEME_OPTIONS[(index + 1) % THEME_OPTIONS.length];
  if (!current || !next) return null;
  const label = `${themeName(current.label)}: passa a ${themeName(next.label).toLowerCase()}`;
  const Icon = current.icon;
  return (
    <Button
      variant="ghost"
      size="icon"
      className="text-muted-foreground"
      aria-label={label}
      title={label}
      onClick={(event) => setPreference(next.value, event)}
    >
      <IconSwap swapKey={current.value}>
        <Icon aria-hidden />
      </IconSwap>
    </Button>
  );
}

function MobileHeader() {
  return (
    <header className="qg-header relative z-20 shrink-0 border-b bg-background pt-[calc(env(safe-area-inset-top)+0.5rem)] md:hidden">
      <div className="flex h-12 items-center justify-between px-4">
        <Logo />
        <div className="flex items-center gap-3">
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
  const order = useTabOrder();
  const others = NAV_ITEMS.filter((item) => !order.includes(item.to));
  const otherActive = others.some((item) => location.pathname.startsWith(item.to));
  const tabs = order.flatMap((to) => NAV_ITEMS.find((item) => item.to === to) ?? []);
  const itemClass = (active: boolean) =>
    cn(
      'relative isolate flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-[min(0.75rem,14px)] font-medium transition-colors',
      'focus-visible:bg-accent focus-visible:outline-none',
      active ? 'text-primary' : 'text-muted-foreground',
    );
  return (
    <nav
      aria-label="Sezioni"
      className="qg-dock fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <QGTabIndicator pathname={location.pathname} />
      <ul className="flex">
        {tabs.map(({ to, label, icon: Icon, end }) => (
          <li key={to} className="min-w-0 flex-1">
            <NavLink
              to={to}
              end={end ?? false}
              onClick={reloadOnReselect(to)}
              className={({ isActive }) => itemClass(isActive)}
            >
              <span className="qg-tile contents">
                <Icon className="size-5" aria-hidden />
              </span>
              {to === '/ripasso' && <ReviewBadge className={CORNER} />}
              <span className="qg-dock-label">{label}</span>
            </NavLink>
          </li>
        ))}
        <li className="min-w-0 flex-1">
          <button
            type="button"
            className={itemClass(otherActive)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            onClick={() => {
              setMoreOpen(true);
            }}
          >
            <span className="qg-tile contents">
              <LayoutGrid className="size-5" aria-hidden />
            </span>
            {!order.includes('/ripasso') && <ReviewBadge className={CORNER} />}
            <span className="qg-dock-label">Altro</span>
          </button>
        </li>
      </ul>
      <MoreSheet open={moreOpen} onOpenChange={setMoreOpen} />
    </nav>
  );
}

/** On the shoulder of a tab's icon. */
const CORNER = 'qg-dock-badge absolute top-1 left-[calc(50%+0.25rem)]';

const SHEET_ROW =
  'flex min-h-12 w-full items-center gap-3 px-4 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset';

/**
 * "Altro" on phones: every other section as a tile, plus theme and logout (no sidebar there),
 * in the navigation kit's bottom sheet. Tapping a section closes the sheet and navigates at
 * the same moment, so the new page comes in while the sheet goes down.
 */
function MoreSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const logout = useLogout();
  const { pathname } = useLocation();
  const order = useTabOrder();
  const others = NAV_ITEMS.filter((item) => !order.includes(item.to));
  const close = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);
  return (
    <QGBottomSheet
      open={open}
      onClose={close}
      title="Altre sezioni"
      footer={
        // One grouped list, like the phone's settings: icon, name, control.
        <div className="w-full divide-y overflow-hidden rounded-[14px] bg-muted/50 text-sm">
          <div className={cn(SHEET_ROW, 'py-1.5')}>
            <Palette className="size-5 text-muted-foreground" aria-hidden />
            <span className="flex-1">Tema</span>
            <ThemeToggle />
          </div>
          <div className={cn(SHEET_ROW, 'py-1.5')}>
            <Sparkles className="size-5 text-muted-foreground" aria-hidden />
            <span className="flex-1">Stile</span>
            <StyleToggle />
          </div>
          <Link to="/impostazioni/barra" className={SHEET_ROW} onClick={close}>
            <SlidersHorizontal className="size-5 text-muted-foreground" aria-hidden />
            <span className="flex-1">Personalizza la barra</span>
            <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
          </Link>
          <button
            type="button"
            className={cn(SHEET_ROW, 'text-destructive')}
            onClick={() => {
              logout.mutate();
            }}
            disabled={logout.isPending}
          >
            {logout.isPending ? <QGSaving /> : <LogOut className="size-5" aria-hidden />}
            Esci
          </button>
        </div>
      }
    >
      <QGSheetGrid label="Sezioni">
        {others.map(({ to, label, icon: Icon }) => (
          <QGSheetItem
            key={to}
            to={to}
            icon={
              <span className="relative">
                <Icon className="size-6" aria-hidden />
                {to === '/ripasso' && (
                  <ReviewBadge className="absolute -top-2 left-[calc(100%-0.25rem)]" />
                )}
              </span>
            }
            label={label}
            current={pathname === to || pathname.startsWith(`${to}/`)}
            onSelect={close}
          />
        ))}
      </QGSheetGrid>
    </QGBottomSheet>
  );
}
