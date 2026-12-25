import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { homelabSchema, serviceSchema, type ServiceInput } from '@qg/shared';
import { apiRequest } from '@/lib/api';

const ok = z.object({ ok: z.literal(true) });
const serviceListSchema = z.object({ services: z.array(serviceSchema) });

export const homelabKeys = { all: ['homelab'] as const };

function useInvalidateHomelab() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: homelabKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['home'] }),
    ]);
}

/** Services are checked every minute on the server; at once when Proxmox's values are the old ones. */
export function useHomelab() {
  return useQuery({
    queryKey: homelabKeys.all,
    queryFn: ({ signal }) => apiRequest('/api/homelab', homelabSchema, { signal }),
    refetchInterval: (query) => (query.state.data?.proxmox.refreshing ? 1500 : 30_000),
  });
}

export function useSaveService() {
  const invalidate = useInvalidateHomelab();
  return useMutation({
    mutationFn: ({ id, input }: { id: number | null; input: ServiceInput }) =>
      id === null
        ? apiRequest('/api/homelab/services', serviceSchema, { method: 'POST', body: input })
        : apiRequest(`/api/homelab/services/${String(id)}`, serviceSchema, {
            method: 'PUT',
            body: input,
          }),
    onSuccess: invalidate,
  });
}

export function useCheckService() {
  const invalidate = useInvalidateHomelab();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/api/homelab/services/${String(id)}/check`, serviceSchema, { method: 'POST' }),
    onSuccess: invalidate,
  });
}

export function useReorderServices() {
  const invalidate = useInvalidateHomelab();
  return useMutation({
    mutationFn: (ids: number[]) =>
      apiRequest('/api/homelab/services/order', serviceListSchema, {
        method: 'PUT',
        body: { ids },
      }),
    onSuccess: invalidate,
  });
}

export function useDeleteService() {
  const invalidate = useInvalidateHomelab();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/api/homelab/services/${String(id)}`, ok, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}
