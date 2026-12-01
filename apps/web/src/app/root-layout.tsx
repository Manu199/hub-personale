import { Link, Outlet } from 'react-router';
import { APP_NAME, APP_SHORT_NAME } from '@qg/shared';
import { ThemeToggle } from './theme-toggle';

/** Minimal shell; the full navigation (sidebar + mobile bottom bar) arrives with Phase 1. */
export function RootLayout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:shadow"
      >
        Vai al contenuto
      </a>
      <header className="sticky top-0 z-10 border-b bg-background/80 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
          <Link to="/" className="flex items-center gap-2 font-semibold" aria-label={APP_NAME}>
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
              {APP_SHORT_NAME}
            </span>
            <span className="hidden sm:inline">{APP_NAME}</span>
          </Link>
          <ThemeToggle />
        </div>
      </header>
      <main
        id="main"
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      >
        <Outlet />
      </main>
    </div>
  );
}
