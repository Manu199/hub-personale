import { useQuery } from '@tanstack/react-query';
import { systemStatusSchema } from '@qg/shared';
import { apiRequest } from '@/lib/api';

export const systemQueryKeys = {
  status: ['system', 'status'] as const,
};

export function useSystemStatus() {
  return useQuery({
    queryKey: systemQueryKeys.status,
    queryFn: ({ signal }) => apiRequest('/api/system/status', systemStatusSchema, { signal }),
    // Uptime and DB size change over time; refresh while the page is visible.
    refetchInterval: 30_000,
  });
}
