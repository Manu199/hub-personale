import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { markLoggedOut } from '@/features/auth/api';
import { ApiError } from '@/lib/api';

/**
 * A 401 UNAUTHORIZED anywhere means the session expired or was revoked from another device:
 * the app drops its cached data and the router sends the user to the login page.
 */
function handleUnauthorized(queryClient: QueryClient, error: unknown) {
  if (error instanceof ApiError && error.status === 401 && error.code === 'UNAUTHORIZED') {
    markLoggedOut(queryClient);
  }
}

export function createQueryClient(): QueryClient {
  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        handleUnauthorized(queryClient, error);
      },
    }),
    mutationCache: new MutationCache({
      onError: (error) => {
        handleUnauthorized(queryClient, error);
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Retry only failures that can heal by themselves (network, 5xx), never 4xx.
        retry: (failureCount, error) =>
          failureCount < 2 &&
          (!(error instanceof ApiError) || error.status === 0 || error.status >= 500),
      },
    },
  });
  return queryClient;
}
