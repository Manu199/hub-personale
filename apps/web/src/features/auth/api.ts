import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { z } from 'zod';
import {
  loginLogPageSchema,
  loginResponseSchema,
  recoveryCodesResponseSchema,
  securityStatusSchema,
  sessionListSchema,
  sessionStateSchema,
  totpSetupResponseSchema,
  type ChangePasswordRequest,
  type LoginRequest,
  type SecondFactorRequest,
  type SecurityPreferences,
  type SessionState,
  type SetupRequest,
  type TotpConfirmRequest,
} from '@qg/shared';
import { forgetCovers } from '@/lib/book-cover-store';
import { forgetPieces } from '@/lib/book-piece-store';
import { apiRequest } from '@/lib/api';

export const authQueryKeys = {
  session: ['auth', 'session'] as const,
  sessions: ['auth', 'sessions'] as const,
  security: ['auth', 'security'] as const,
  loginLog: (outcome: string) => ['auth', 'login-log', outcome] as const,
  /** true after "Esci", false after an expired session (see markLoggedOut). */
  explicitLogout: ['auth', 'explicit-logout'] as const,
};

const KEPT_ON_LOGOUT = new Set([
  authQueryKeys.session.join('/'),
  authQueryKeys.explicitLogout.join('/'),
]);

const okSchema = z.object({ ok: z.literal(true) });
const revokedSchema = z.object({ revoked: z.number() });

/** Whether this browser is logged in. Asked once at startup and after login/logout. */
export function useSessionState() {
  return useQuery({
    queryKey: authQueryKeys.session,
    queryFn: ({ signal }) => apiRequest('/api/auth/session', sessionStateSchema, { signal }),
    staleTime: 5 * 60_000,
  });
}

/**
 * Marks the browser as logged out without a round trip: after "Esci" (`explicit`) or after a
 * 401 anywhere (the session expired or was revoked from another device). Only in the second case
 * does the login page bring the user back to the page they were on.
 */
export function markLoggedOut(queryClient: QueryClient, options: { explicit?: boolean } = {}) {
  const loggedOut: SessionState = { authenticated: false };
  forgetCovers();
  forgetPieces();
  queryClient.setQueryData(authQueryKeys.explicitLogout, options.explicit === true);
  // Update the session before dropping the rest: removing a query that has observers (the
  // route guard) would detach them, and they would never see the change.
  queryClient.setQueryData(authQueryKeys.session, loggedOut);
  queryClient.removeQueries({
    predicate: (query) => !KEPT_ON_LOGOUT.has(query.queryKey.join('/')),
  });
}

/** Read by the route guard: was the last logout a deliberate "Esci"? */
export function wasExplicitLogout(queryClient: QueryClient): boolean {
  return queryClient.getQueryData<boolean>(authQueryKeys.explicitLogout) === true;
}

export function useLogin() {
  return useMutation({
    mutationFn: (body: LoginRequest) =>
      apiRequest('/api/auth/login', loginResponseSchema, { method: 'POST', body }),
  });
}

/** First start: creates the account and logs in. */
export function useSetup() {
  return useMutation({
    mutationFn: (body: SetupRequest) =>
      apiRequest('/api/auth/setup', loginResponseSchema, { method: 'POST', body }),
  });
}

export function useSecondFactor() {
  return useMutation({
    mutationFn: (body: SecondFactorRequest) =>
      apiRequest('/api/auth/second-factor', loginResponseSchema, { method: 'POST', body }),
  });
}

/** After a deliberate logout the next login starts from the Home. */
function useLeaveToLogin() {
  const queryClient = useQueryClient();
  return () => {
    markLoggedOut(queryClient, { explicit: true });
  };
}

export function useLogout() {
  const leave = useLeaveToLogin();
  return useMutation({
    mutationFn: () => apiRequest('/api/auth/logout', okSchema, { method: 'POST' }),
    // Even if the request fails (e.g. offline), this browser forgets the session.
    onSettled: leave,
  });
}

export function useLogoutEverywhere() {
  const leave = useLeaveToLogin();
  return useMutation({
    mutationFn: () => apiRequest('/api/auth/logout-all', revokedSchema, { method: 'POST' }),
    onSuccess: leave,
  });
}

// --- Devices --------------------------------------------------------------------------------

export function useSessions() {
  return useQuery({
    queryKey: authQueryKeys.sessions,
    queryFn: ({ signal }) => apiRequest('/api/auth/sessions', sessionListSchema, { signal }),
  });
}

export function useRevokeSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/auth/sessions/${encodeURIComponent(id)}`, okSchema, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authQueryKeys.sessions }),
  });
}

export function useRevokeOtherSessions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiRequest('/api/auth/sessions/revoke-others', revokedSchema, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authQueryKeys.sessions }),
  });
}

// --- Security -------------------------------------------------------------------------------

export function useSecurityStatus() {
  return useQuery({
    queryKey: authQueryKeys.security,
    queryFn: ({ signal }) => apiRequest('/api/auth/security', securityStatusSchema, { signal }),
  });
}

export function useUpdateSecurityPreferences() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SecurityPreferences) =>
      apiRequest('/api/auth/security/preferences', securityStatusSchema, { method: 'PUT', body }),
    onSuccess: (status) => {
      queryClient.setQueryData(authQueryKeys.security, status);
    },
  });
}

export function useChangePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ChangePasswordRequest) =>
      apiRequest('/api/auth/password', okSchema, { method: 'POST', body }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: authQueryKeys.security }),
        queryClient.invalidateQueries({ queryKey: authQueryKeys.sessions }),
      ]),
  });
}

export function useTotpSetup() {
  return useMutation({
    mutationFn: (currentPassword: string) =>
      apiRequest('/api/auth/totp/setup', totpSetupResponseSchema, {
        method: 'POST',
        body: { currentPassword },
      }),
  });
}

function useSecurityMutation<TBody, TResult>(path: string, schema: z.ZodType<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TBody) => apiRequest(path, schema, { method: 'POST', body }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: authQueryKeys.security }),
        queryClient.invalidateQueries({ queryKey: authQueryKeys.session }),
      ]),
  });
}

export const useTotpEnable = () =>
  useSecurityMutation<{ code: string }, z.infer<typeof recoveryCodesResponseSchema>>(
    '/api/auth/totp/enable',
    recoveryCodesResponseSchema,
  );

export const useTotpDisable = () =>
  useSecurityMutation<TotpConfirmRequest, z.infer<typeof okSchema>>(
    '/api/auth/totp/disable',
    okSchema,
  );

export const useRegenerateRecoveryCodes = () =>
  useSecurityMutation<TotpConfirmRequest, z.infer<typeof recoveryCodesResponseSchema>>(
    '/api/auth/recovery-codes',
    recoveryCodesResponseSchema,
  );

// --- Login log ------------------------------------------------------------------------------

export type LoginLogFilter = 'all' | 'success' | 'failure';

export function useLoginLog(outcome: LoginLogFilter) {
  return useInfiniteQuery({
    queryKey: authQueryKeys.loginLog(outcome),
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ limit: '50', outcome });
      if (pageParam !== undefined) params.set('before', String(pageParam));
      return apiRequest(`/api/auth/login-log?${params.toString()}`, loginLogPageSchema, {
        signal,
      });
    },
    getNextPageParam: (lastPage) => lastPage.nextBefore ?? undefined,
  });
}
