import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { schoolEventListSchema, schoolEventSchema, schoolSyncStateSchema } from '@qg/shared';
import { apiRequest } from '@/lib/api';

export const schoolKeys = {
  all: ['school'] as const,
  status: ['school', 'status'] as const,
  events: (from: string, to: string) => ['school', 'events', from, to] as const,
  event: (id: number) => ['school', 'event', id] as const,
};

/** Whether the register is connected and how the last sync went. */
export function useSchoolStatus() {
  return useQuery({
    queryKey: schoolKeys.status,
    queryFn: ({ signal }) => apiRequest('/api/school/status', schoolSyncStateSchema, { signal }),
    // The server syncs every half hour on its own: pick that up while the page is open.
    refetchInterval: 5 * 60_000,
  });
}

/** Register events of the visible dates (not asked while the register is not connected). */
export function useSchoolEvents(range: { from: string; to: string } | null, enabled: boolean) {
  return useQuery({
    queryKey: schoolKeys.events(range?.from ?? '', range?.to ?? ''),
    queryFn: ({ signal }) =>
      apiRequest(
        `/api/school/events?from=${range?.from ?? ''}&to=${range?.to ?? ''}`,
        schoolEventListSchema,
        { signal },
      ),
    select: (data) => data.events,
    enabled: enabled && range !== null,
    placeholderData: keepPreviousData,
  });
}

export function useSchoolEvent(id: number) {
  return useQuery({
    queryKey: schoolKeys.event(id),
    queryFn: ({ signal }) =>
      apiRequest(`/api/school/events/${String(id)}`, schoolEventSchema, { signal }),
  });
}

/** «Sincronizza adesso»: refreshes status and events whatever the outcome. */
export function useSyncSchool() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiRequest('/api/school/sync', schoolSyncStateSchema, { method: 'POST' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: schoolKeys.all }),
  });
}
