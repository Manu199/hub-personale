import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  briefingPreviewSchema,
  briefingStateSchema,
  briefingTestResultSchema,
  type BriefingSettings,
} from '@qg/shared';
import { apiRequest } from '@/lib/api';

export const briefingKeys = {
  all: ['briefing'] as const,
  state: () => [...briefingKeys.all, 'state'] as const,
  preview: () => [...briefingKeys.all, 'preview'] as const,
};

export function useBriefing() {
  return useQuery({
    queryKey: briefingKeys.state(),
    queryFn: ({ signal }) => apiRequest('/api/briefing', briefingStateSchema, { signal }),
  });
}

export function useSaveBriefing() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: BriefingSettings) =>
      apiRequest('/api/briefing', briefingStateSchema, { method: 'PUT', body: settings }),
    onSuccess: (state) => {
      queryClient.setQueryData(briefingKeys.state(), state);
      void queryClient.invalidateQueries({ queryKey: briefingKeys.preview() });
    },
  });
}

/** Built on demand (button «Anteprima»): it asks the weather, the sheet and the markets. */
export function useBriefingPreview(enabled: boolean) {
  return useQuery({
    queryKey: briefingKeys.preview(),
    queryFn: ({ signal }) => apiRequest('/api/briefing/preview', briefingPreviewSchema, { signal }),
    enabled,
    staleTime: 60_000,
  });
}

export function useTestBriefing() {
  return useMutation({
    mutationFn: () =>
      apiRequest('/api/briefing/test', briefingTestResultSchema, { method: 'POST', body: {} }),
  });
}
