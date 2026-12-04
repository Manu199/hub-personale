import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { expenseMonthSchema, expenseSchema, type ExpenseInput } from '@qg/shared';
import { apiRequest } from '@/lib/api';

const ok = z.object({ ok: z.literal(true) });

export const expenseKeys = {
  all: ['expenses'] as const,
  month: (month: string) => ['expenses', 'month', month] as const,
};

/** The Home shows the month total too. */
function useInvalidateExpenses() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: expenseKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['home'] }),
    ]);
}

export function useExpenseMonth(month: string) {
  return useQuery({
    queryKey: expenseKeys.month(month),
    queryFn: ({ signal }) =>
      apiRequest(`/api/expenses?month=${month}`, expenseMonthSchema, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useSaveExpense() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: ({ id, input }: { id: number | null; input: ExpenseInput }) =>
      id === null
        ? apiRequest('/api/expenses', expenseSchema, { method: 'POST', body: input })
        : apiRequest(`/api/expenses/${String(id)}`, expenseSchema, { method: 'PUT', body: input }),
    onSuccess: invalidate,
  });
}

export function useDeleteExpense() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: (id: number) => apiRequest(`/api/expenses/${String(id)}`, ok, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}
