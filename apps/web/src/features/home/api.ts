import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  captureResultSchema,
  homeSchema,
  homeWeatherSchema,
  homeProfileLinkSchema,
  homeProfilesSchema,
  homeWidgetsSchema,
  userNameSchema,
  type HomeData,
  type HomeWidget,
} from '@qg/shared';
import { apiRequest } from '@/lib/api';

export const homeKeys = {
  home: ['home'] as const,
  /** Not under "home": invalidating the Home must not refetch the weather. */
  weather: ['weather'] as const,
};

export function useHome() {
  return useQuery({
    queryKey: homeKeys.home,
    queryFn: ({ signal }) => apiRequest('/api/home', homeSchema, { signal }),
    // The day changes, events start and end: keep it fresh while the page stays open.
    refetchInterval: 5 * 60_000,
  });
}

export function useWeather(enabled: boolean) {
  return useQuery({
    queryKey: homeKeys.weather,
    queryFn: ({ signal }) => apiRequest('/api/home/weather/home', homeWeatherSchema, { signal }),
    enabled,
    staleTime: 10 * 60_000,
    refetchInterval: 15 * 60_000,
    retry: false,
  });
}

/** Every change of layouts answers with the new ones: the Home on screen follows at once. */
function useLayoutMutation<T, R extends Partial<Pick<HomeData, 'widgets' | 'profiles'>>>(
  send: (input: T) => Promise<R>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: ({ widgets, profiles }) => {
      queryClient.setQueryData<HomeData>(
        homeKeys.home,
        (home) =>
          home && {
            ...home,
            widgets: widgets ?? home.widgets,
            profiles: profiles ?? home.profiles,
          },
      );
    },
  });
}

const profileUrl = (id: string, rest = '') => `/api/home/profiles/${encodeURIComponent(id)}${rest}`;

export function useSaveHomeWidgets() {
  return useLayoutMutation(
    ({
      profile,
      widgets,
    }: {
      profile: string | null;
      widgets: HomeWidget[];
    }): Promise<Partial<Pick<HomeData, 'widgets' | 'profiles'>>> =>
      profile === null
        ? apiRequest('/api/home/widgets', homeWidgetsSchema, { method: 'PUT', body: { widgets } })
        : apiRequest(profileUrl(profile), homeProfilesSchema, {
            method: 'PATCH',
            body: { widgets },
          }),
  );
}

export function useCreateProfile() {
  return useLayoutMutation((name: string) =>
    apiRequest('/api/home/profiles', homeProfilesSchema, { method: 'POST', body: { name } }),
  );
}

export function useRenameProfile() {
  return useLayoutMutation(({ id, name }: { id: string; name: string }) =>
    apiRequest(profileUrl(id), homeProfilesSchema, { method: 'PATCH', body: { name } }),
  );
}

export function useDeleteProfile() {
  return useLayoutMutation((id: string) =>
    apiRequest(profileUrl(id), homeProfilesSchema, { method: 'DELETE' }),
  );
}

export function useCreateProfileLink() {
  return useLayoutMutation((id: string) =>
    apiRequest(profileUrl(id, '/link'), homeProfileLinkSchema, { method: 'POST' }),
  );
}

export function useRevokeProfileLink() {
  return useLayoutMutation((id: string) =>
    apiRequest(profileUrl(id, '/link'), homeProfilesSchema, { method: 'DELETE' }),
  );
}

export function useSaveUserName() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      apiRequest('/api/home/name', userNameSchema, { method: 'PUT', body: { name } }),
    onSuccess: ({ name }) => {
      queryClient.setQueryData<HomeData>(
        homeKeys.home,
        (home) => home && { ...home, userName: name },
      );
    },
  });
}

/** Quick capture: a diary entry, a to-do or an event, depending on the prefix. */
export function useCapture() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (text: string) =>
      apiRequest('/api/home/capture', captureResultSchema, { method: 'POST', body: { text } }),
    onSuccess: () =>
      Promise.all(
        [['home'], ['diary'], ['calendar'], ['tasks']].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
