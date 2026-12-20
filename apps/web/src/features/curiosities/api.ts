import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { curiositiesSchema, curiositySettingsSchema, type CuriositySettings } from '@qg/shared';
import { apiRequest } from '@/lib/api';

export const curiosityKeys = {
  all: ['curiosities'] as const,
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
