import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  curiositiesSchema,
  curiositySettingsSchema,
  homeCuriositiesSchema,
  type CuriosityHomeChoice,
  type CuriositySettings,
} from '@qg/shared';
import { apiRequest } from '@/lib/api';

export const curiosityKeys = {
  all: ['curiosities'] as const,
  home: ['curiosities', 'home'] as const,
  day: (date: string | null) => ['curiosities', date] as const,
};

/** `date` null = today, decided by the server (Italian time). */
export function useCuriosities(date: string | null) {
  return useQuery({
    queryKey: curiosityKeys.day(date),
    queryFn: ({ signal }) =>
      apiRequest(`/api/curiosities${date ? `?data=${date}` : ''}`, curiositiesSchema, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useSaveCuriositySettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: CuriositySettings) =>
      apiRequest('/api/curiosities/settings', curiositySettingsSchema, {
        method: 'PUT',
        body: settings,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: curiosityKeys.all }),
  });
}

/** The Home box: today's fact and words, as chosen for the Home. */
export function useHomeCuriosities() {
  return useQuery({
    queryKey: curiosityKeys.home,
    queryFn: ({ signal }) => apiRequest('/api/curiosities/home', homeCuriositiesSchema, { signal }),
  });
}

export function useSaveHomeCuriosities() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (choice: CuriosityHomeChoice) =>
      apiRequest('/api/curiosities/home', homeCuriositiesSchema, { method: 'PUT', body: choice }),
    onSuccess: (data) => queryClient.setQueryData(curiosityKeys.home, data),
  });
}
