import { Navigate, createBrowserRouter, type RouteObject } from 'react-router';
import { StatusPage } from '@/features/system/status-page';
import { RootLayout } from './root-layout';
import { NotFound, RouteError } from './route-error';

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    errorElement: <RouteError />,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          // Until the Home page exists (Phase 1), the root opens the system status.
          { index: true, element: <Navigate to="/sistema" replace /> },
          { path: 'sistema', element: <StatusPage /> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
];

export const createAppRouter = () => createBrowserRouter(routes);
