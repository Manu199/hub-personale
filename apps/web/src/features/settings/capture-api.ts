import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { captureTokenListSchema, createdCaptureTokenSchema } from '@qg/shared';
import { apiRequest } from '@/lib/api';

const ok = z.object({ ok: z.literal(true) });

export const captureTokenKeys = { all: ['capture-tokens'] as const };

export function useCaptureTokens() {
  return useQuery({
    queryKey: captureTokenKeys.all,
    queryFn: ({ signal }) =>
      apiRequest('/api/capture/tokens', captureTokenListSchema, { signal }).then(
        (result) => result.tokens,
      ),
  });
}

export function useCreateCaptureToken() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      apiRequest('/api/capture/tokens', createdCaptureTokenSchema, {
        method: 'POST',
        body: { name },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: captureTokenKeys.all }),
  });
}

export function useRevokeCaptureToken() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/api/capture/tokens/${String(id)}`, ok, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: captureTokenKeys.all }),
  });
}
