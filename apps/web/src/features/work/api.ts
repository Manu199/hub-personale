import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { workMonthSchema, workStatusSchema, workSummarySchema } from '@qg/shared';
import { apiRequest } from '@/lib/api';

export const workKeys = {
  all: ['work'] as const,
  status: () => [...workKeys.all, 'status'] as const,
  summary: () => [...workKeys.all, 'summary'] as const,
  month: (month: string) => [...workKeys.all, 'month', month] as const,
};

/** The server asks Google at most every 15 minutes anyway. */
const STALE_MS = 5 * 60_000;

export function useWorkStatus() {
  return useQuery({
    queryKey: workKeys.status(),
    queryFn: ({ signal }) => apiRequest('/api/work/status', workStatusSchema, { signal }),
    staleTime: Infinity,
  });
}

export function useWorkSummary(enabled: boolean) {
  return useQuery({
    queryKey: workKeys.summary(),
    queryFn: ({ signal }) => apiRequest('/api/work/summary', workSummarySchema, { signal }),
    staleTime: STALE_MS,
    enabled,
  });
}

export function useWorkMonth(month: string, enabled: boolean) {
  return useQuery({
    queryKey: workKeys.month(month),
    queryFn: ({ signal }) => apiRequest(`/api/work/months/${month}`, workMonthSchema, { signal }),
    staleTime: STALE_MS,
    enabled,
  });
}

/** «Aggiorna»: asks Google now instead of using the copy saved by the server. */
export function useRefreshWorkMonth(month: string) {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try {
      const fresh = await apiRequest(`/api/work/months/${month}?refresh=1`, workMonthSchema);
      queryClient.setQueryData(workKeys.month(month), fresh);
      await queryClient.invalidateQueries({ queryKey: workKeys.summary() });
    } finally {
      setRefreshing(false);
    }
  };
  return { refresh, refreshing };
}
