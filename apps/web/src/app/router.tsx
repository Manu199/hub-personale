import { Navigate, createBrowserRouter, type RouteObject } from 'react-router';
import { HomePage } from '@/features/home/home-page';
import { AppShell } from './app-shell';
import { RequireAuth } from './require-auth';
import { setSectionLoader } from '@/lib/tabs';
import { NotFound, RouteError } from './route-error';

/*
 * The Home ships in the main bundle (it is the first page after login); the login page and the
 * settings are loaded on demand, so the app opens faster on a phone.
 */
export const routes: RouteObject[] = [
  {
    path: '/login',
    errorElement: <RouteError />,
    lazy: async () => ({ Component: (await import('@/features/auth/login-page')).LoginPage }),
  },
  {
    // Read-only screen opened with a secret link: no login, no app shell.
    path: '/schermo',
    errorElement: <RouteError />,
    lazy: async () => ({ Component: (await import('@/features/screen/screen-page')).ScreenPage }),
  },
  {
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    errorElement: <RouteError />,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { index: true, element: <HomePage /> },
          {
            path: 'diario',
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import('@/features/diary/diary-page')).DiaryPage,
                }),
              },
              {
                path: 'nuova',
                lazy: async () => ({
                  Component: (await import('@/features/diary/entry-editor-page')).EntryEditorPage,
                }),
              },
              {
                path: 'categorie',
                lazy: async () => ({
                  Component: (await import('@/features/diary/categories-page')).CategoriesPage,
                }),
              },
              {
                path: 'cestino',
                lazy: async () => ({
                  Component: (await import('@/features/diary/trash-page')).TrashPage,
                }),
              },
              {
                path: ':id',
                lazy: async () => ({
                  Component: (await import('@/features/diary/entry-page')).EntryPage,
                }),
              },
              {
                path: ':id/modifica',
                lazy: async () => ({
                  Component: (await import('@/features/diary/entry-editor-page')).EntryEditorPage,
                }),
              },
            ],
          },
          {
            path: 'calendario',
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import('@/features/calendar/calendar-page')).CalendarPage,
                }),
              },
              {
                path: 'cestino',
                lazy: async () => ({
                  Component: (await import('@/features/calendar/trash-page')).CalendarTrashPage,
                }),
              },
              {
                path: 'orario',
                lazy: async () => ({
                  Component: (await import('@/features/calendar/timetable-page')).TimetablePage,
                }),
              },
            ],
          },
          {
            path: 'drive',
            lazy: async () => ({
              Component: (await import('@/features/drive/drive-page')).DrivePage,
            }),
          },
          {
            path: 'mercati',
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import('@/features/market/market-page')).MarketPage,
                }),
              },
              {
                path: ':symbol',
                lazy: async () => ({
                  Component: (await import('@/features/market/symbol-page')).SymbolPage,
                }),
              },
            ],
          },
          {
            path: 'abitudini',
            lazy: async () => ({
              Component: (await import('@/features/habits/habits-page')).HabitsPage,
            }),
          },
          {
            path: 'ripasso',
            lazy: async () => ({
              Component: (await import('@/features/review/review-layout')).ReviewLayout,
            }),
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import('@/features/review/review-session-page'))
                    .ReviewSessionPage,
                }),
              },
              {
                path: 'schede',
                lazy: async () => ({
                  Component: (await import('@/features/review/cards-page')).CardsPage,
                }),
              },
              {
                path: 'statistiche',
                lazy: async () => ({
                  Component: (await import('@/features/review/stats-page')).StatsPage,
                }),
              },
            ],
          },
          {
            path: 'attivita',
            lazy: async () => ({
              Component: (await import('@/features/tasks/tasks-page')).TasksPage,
            }),
          },
          {
            path: 'segnalibri',
            lazy: async () => ({
              Component: (await import('@/features/bookmarks/bookmarks-page')).BookmarksPage,
            }),
          },
          {
            path: 'spese',
            lazy: async () => ({
              Component: (await import('@/features/expenses/expenses-page')).ExpensesPage,
            }),
          },
          {
            path: 'meteo',
            lazy: async () => ({
              Component: (await import('@/features/weather/weather-page')).WeatherPage,
            }),
          },
          {
            path: 'curiosita',
            lazy: async () => ({
              Component: (await import('@/features/curiosities/curiosities-page')).CuriositiesPage,
            }),
          },
          {
            path: 'libri',
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import('@/features/books/books-page')).BooksPage,
                }),
              },
              {
                path: ':id',
                lazy: async () => ({
                  Component: (await import('@/features/books/reader-page')).ReaderPage,
                }),
              },
            ],
          },
          {
            path: 'lavoro',
            lazy: async () => ({
              Component: (await import('@/features/work/work-page')).WorkPage,
            }),
          },
          {
            path: 'musica',
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import('@/features/music/music-page')).MusicPage,
                }),
              },
              {
                path: 'album/:id',
                lazy: async () => ({
                  Component: (await import('@/features/music/collection-pages')).AlbumPage,
                }),
              },
              {
                path: 'artista/:id',
                lazy: async () => ({
                  Component: (await import('@/features/music/collection-pages')).ArtistPage,
                }),
              },
              {
                path: 'playlist/:id',
                lazy: async () => ({
                  Component: (await import('@/features/music/collection-pages')).PlaylistPage,
                }),
              },
            ],
          },
          {
            path: 'homelab',
            lazy: async () => ({
              Component: (await import('@/features/homelab/homelab-page')).HomelabPage,
            }),
          },
          {
            path: 'impostazioni',
            lazy: async () => ({
              Component: (await import('@/features/settings/settings-layout')).SettingsLayout,
            }),
            children: [
              { index: true, element: <Navigate to="sicurezza" replace /> },
              {
                path: 'sicurezza',
                lazy: async () => ({
                  Component: (await import('@/features/settings/security-page')).SecurityPage,
                }),
              },
              {
                path: 'dispositivi',
                lazy: async () => ({
                  Component: (await import('@/features/settings/devices-page')).DevicesPage,
                }),
              },
              {
                path: 'accessi',
                lazy: async () => ({
                  Component: (await import('@/features/settings/login-log-page')).LoginLogPage,
                }),
              },
              {
                path: 'notifiche',
                lazy: async () => ({
                  Component: (await import('@/features/settings/notifications-page'))
                    .NotificationsPage,
                }),
              },
              {
                path: 'riepilogo',
                lazy: async () => ({
                  Component: (await import('@/features/settings/briefing-page')).BriefingPage,
                }),
              },
              {
                path: 'calendario',
                lazy: async () => ({
                  Component: (await import('@/features/settings/calendar-feeds-page'))
                    .CalendarFeedsPage,
                }),
              },
              {
                path: 'cattura',
                lazy: async () => ({
                  Component: (await import('@/features/settings/capture-tokens-page'))
                    .CaptureTokensPage,
                }),
              },
              {
                path: 'barra',
                lazy: async () => ({
                  Component: (await import('@/features/settings/tab-bar-page')).TabBarPage,
                }),
              },
              {
                path: 'home',
                lazy: async () => ({
                  Component: (await import('@/features/settings/home-widgets-page'))
                    .HomeWidgetsPage,
                }),
              },
              {
                path: 'ripasso',
                lazy: async () => ({
                  Component: (await import('@/features/settings/review-settings-page'))
                    .ReviewSettingsPage,
                }),
              },
              {
                path: 'backup',
                lazy: async () => ({
                  Component: (await import('@/features/settings/backup-page')).BackupPage,
                }),
              },
              {
                path: 'privacy',
                lazy: async () => ({
                  Component: (await import('@/features/settings/privacy-page')).PrivacyPage,
                }),
              },
              {
                path: 'aspetto',
                lazy: async () => ({
                  Component: (await import('@/features/settings/appearance-page')).AppearancePage,
                }),
              },
              {
                path: 'sistema',
                lazy: async () => ({
                  Component: (await import('@/features/system/status-page')).StatusPage,
                }),
              },
            ],
          },
          // Old address of the status page (Phase 0).
          { path: 'sistema', element: <Navigate to="/impostazioni/sistema" replace /> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
];

/** Downloads the code of a section's first page; the browser keeps it for when it opens. */
setSectionLoader((to) => {
  const sections = routes
    .flatMap((route) => route.children ?? [])
    .flatMap((it) => it.children ?? []);
  const section = sections.find((route) => route.path === to.slice(1));
  const load = section?.lazy ?? section?.children?.find((route) => route.index)?.lazy;
  if (typeof load !== 'function') return;
  load().catch(() => {
    // Offline: tried again when the section is opened.
  });
});

export const createAppRouter = () => createBrowserRouter(routes);
