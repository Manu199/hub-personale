import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import {
  walletCategorySchema,
  walletMonthSchema,
  walletOverviewSchema,
  walletStatusSchema,
  walletSummarySchema,
  type WalletSyncSettings,
} from '@qg/shared';
import { apiRequest } from '@/lib/api';

export const walletKeys = {
  all: ['wallet'] as const,
  status: () => [...walletKeys.all, 'status'] as const,
  overview: () => [...walletKeys.all, 'overview'] as const,
  summary: () => [...walletKeys.all, 'summary'] as const,
  categories: () => [...walletKeys.all, 'categories'] as const,
  month: (month: string) => [...walletKeys.all, 'month', month] as const,
};

/** The server asks Wallet at most every 10 minutes anyway (300 requests an hour allowed). */
const STALE_MS = 5 * 60_000;

export function useWalletStatus() {
  return useQuery({
    queryKey: walletKeys.status(),
    queryFn: ({ signal }) => apiRequest('/api/wallet/status', walletStatusSchema, { signal }),
    staleTime: 30_000,
  });
}

export function useWalletOverview(enabled: boolean) {
  return useQuery({
    queryKey: walletKeys.overview(),
    queryFn: ({ signal }) => apiRequest('/api/wallet/overview', walletOverviewSchema, { signal }),
    staleTime: STALE_MS,
    enabled,
  });
}

export function useWalletSummary(enabled: boolean) {
  return useQuery({
    queryKey: walletKeys.summary(),
    queryFn: ({ signal }) => apiRequest('/api/wallet/summary', walletSummarySchema, { signal }),
    staleTime: STALE_MS,
    enabled,
  });
}

export function useWalletMonth(month: string, enabled: boolean) {
  return useQuery({
    queryKey: walletKeys.month(month),
    queryFn: ({ signal }) =>
      apiRequest(`/api/wallet/months/${month}`, walletMonthSchema, { signal }),
    staleTime: STALE_MS,
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useWalletCategories(enabled: boolean) {
  return useQuery({
    queryKey: walletKeys.categories(),
    queryFn: ({ signal }) =>
      apiRequest('/api/wallet/categories', z.array(walletCategorySchema), { signal }),
    staleTime: 60 * 60_000,
    enabled,
  });
}

/** «Aggiorna»: asks Wallet now instead of using the copy saved by the server. */
export function useRefreshWallet(month: string) {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try {
      const [overview, data] = await Promise.all([
        apiRequest('/api/wallet/overview?refresh=1', walletOverviewSchema),
        apiRequest(`/api/wallet/months/${month}?refresh=1`, walletMonthSchema),
      ]);
      queryClient.setQueryData(walletKeys.overview(), overview);
      queryClient.setQueryData(walletKeys.month(month), data);
      await queryClient.invalidateQueries({ queryKey: walletKeys.summary() });
    } finally {
      setRefreshing(false);
    }
  };
  return { refresh, refreshing };
}

export function useSaveWalletSync() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: WalletSyncSettings) =>
      apiRequest('/api/wallet/sync', walletStatusSchema, { method: 'PUT', body: settings }),
    onSuccess: (status) => {
      queryClient.setQueryData(walletKeys.status(), status);
    },
  });
}

export function useRetryWallet() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiRequest('/api/wallet/sync/retry', walletStatusSchema, { method: 'POST', body: {} }),
    onSuccess: (status) =>
      Promise.all([
        queryClient.setQueryData(walletKeys.status(), status),
        queryClient.invalidateQueries({ queryKey: ['expenses'] }),
        queryClient.invalidateQueries({ queryKey: walletKeys.all }),
      ]),
  });
}
