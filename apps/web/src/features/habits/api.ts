import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  habitHistorySchema,
  habitListSchema,
  habitSchema,
  type HabitInput,
  type HabitUpdate,
} from '@qg/shared';
import { apiRequest } from '@/lib/api';

const ok = z.object({ ok: z.literal(true) });

export const habitKeys = {
  all: ['habits'] as const,
  list: (archived: boolean) => ['habits', 'list', archived] as const,
  history: (id: number) => ['habits', 'history', id] as const,
};

/** Habits also appear on the Home. */
function useInvalidateHabits() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: habitKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['home'] }),
    ]);
}

export function useHabits(archived = false) {
  return useQuery({
    queryKey: habitKeys.list(archived),
    queryFn: ({ signal }) =>
      apiRequest(`/api/habits?archived=${String(archived)}`, habitListSchema, { signal }),
    select: (data) => data.habits,
  });
}

export function useHabitHistory(id: number, enabled: boolean) {
  return useQuery({
    queryKey: habitKeys.history(id),
    queryFn: ({ signal }) =>
      apiRequest(`/api/habits/${String(id)}/history`, habitHistorySchema, { signal }),
    enabled,
  });
}

export function useCreateHabit() {
  const invalidate = useInvalidateHabits();
  return useMutation({
    mutationFn: (input: HabitInput) =>
      apiRequest('/api/habits', habitSchema, { method: 'POST', body: input }),
    onSuccess: invalidate,
  });
}

export function useUpdateHabit() {
  const invalidate = useInvalidateHabits();
  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: HabitUpdate }) =>
      apiRequest(`/api/habits/${String(id)}`, habitSchema, { method: 'PUT', body: input }),
    onSuccess: invalidate,
  });
}

export function useDeleteHabit() {
  const invalidate = useInvalidateHabits();
  return useMutation({
    mutationFn: (id: number) => apiRequest(`/api/habits/${String(id)}`, ok, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function useReorderHabits() {
  const invalidate = useInvalidateHabits();
  return useMutation({
    mutationFn: (ids: number[]) =>
      apiRequest('/api/habits/order', habitListSchema, { method: 'PUT', body: { ids } }),
    onSuccess: invalidate,
  });
}

/** Sets how many times the habit was done on a day (0 clears it). */
export function useSetHabitCount() {
  const invalidate = useInvalidateHabits();
  return useMutation({
    mutationFn: ({ id, date, count }: { id: number; date: string; count: number }) =>
      apiRequest(`/api/habits/${String(id)}/days/${date}`, habitSchema, {
        method: 'PUT',
        body: { count },
      }),
    onSuccess: invalidate,
  });
}
