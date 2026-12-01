import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { vi } from 'vitest';
import type { SecurityStatus, SessionState } from '@qg/shared';
import { createQueryClient } from '@/app/query-client';
import { routes } from '@/app/router';
import { ThemeProvider } from '@/app/theme';
import { Toaster } from '@/components/ui/sonner';

/** Renders the real route tree at `path`, with a fresh query client that never retries. */
export function renderRoute(path: string) {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false, refetchInterval: false } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  return {
    router,
    queryClient,
    ...render(
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
          <Toaster />
        </QueryClientProvider>
      </ThemeProvider>,
    ),
  };
}

/** A fetch that stays pending forever: keeps the UI in its loading state. */
export function neverSettles(): Promise<Response> {
  return new Promise<Response>(() => undefined);
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export const AUTHENTICATED: SessionState = {
  authenticated: true,
  sessionId: 'a'.repeat(64),
  remember: false,
  expiresAt: '2026-12-02T08:00:00.000Z',
  totpEnabled: false,
};

export const SECURITY: SecurityStatus = {
  totpEnabled: false,
  totpEnabledAt: null,
  recoveryCodesLeft: 0,
  passwordChangedAt: null,
  passwordSource: 'env',
  rememberDays: 30,
};

type Handler =
  Response | ((init: RequestInit | undefined, url: URL) => Response | Promise<Response>);

/**
 * Fake API keyed by "METHOD /path" (query string ignored). Unknown endpoints fail the test
 * loudly instead of hanging. Returns the mock to inspect calls.
 */
export function mockApi(routes: Record<string, Handler>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      'http://localhost',
    );
    const key = `${init?.method ?? 'GET'} ${url.pathname}`;
    const handler = routes[key];
    if (handler === undefined) throw new Error(`Unexpected API call: ${key}`);
    return typeof handler === 'function' ? handler(init, url) : handler.clone();
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** Endpoints every logged-in page touches. */
export function loggedInApi(extra: Record<string, Handler> = {}) {
  return mockApi({
    'GET /api/auth/session': jsonResponse(AUTHENTICATED),
    'GET /api/auth/security': jsonResponse(SECURITY),
    ...extra,
  });
}

type FetchMock = ReturnType<typeof mockApi>;

/** URL and parsed JSON body of the first call to "METHOD /path" made through mockApi. */
export function findCall(fetchMock: FetchMock, method: string, path: string) {
  for (const [input, init] of fetchMock.mock.calls) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if ((init?.method ?? 'GET') === method && new URL(url, 'http://localhost').pathname === path) {
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      return { url, body, headers: (init?.headers ?? {}) as Record<string, string> };
    }
  }
  return undefined;
}
