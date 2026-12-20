import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  captureResultSchema,
  homeSchema,
  homeWeatherSchema,
  homeWidgetsSchema,
  userNameSchema,
  type HomeData,
  type HomeWidget,
} from '@qg/shared';
import { apiRequest } from '@/lib/api';

export const homeKeys = {
  home: ['home'] as const,
  widgets: ['home', 'widgets'] as const,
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

export function useHomeWidgets() {
  return useQuery({
    queryKey: homeKeys.widgets,
    queryFn: ({ signal }) => apiRequest('/api/home/widgets', homeWidgetsSchema, { signal }),
    select: (data) => data.widgets,
  });
}

export function useSaveHomeWidgets() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (widgets: HomeWidget[]) =>
      apiRequest('/api/home/widgets', homeWidgetsSchema, { method: 'PUT', body: { widgets } }),
    onSuccess: (data) => {
      queryClient.setQueryData(homeKeys.widgets, data);
      return queryClient.invalidateQueries({ queryKey: homeKeys.home, exact: true });
    },
  });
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
