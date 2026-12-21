import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  alertListSchema,
  alertSchema,
  historySchema,
  marketStatusSchema,
  newsListSchema,
  patternScanSchema,
  portfolioSchema,
  quoteSchema,
  searchResultsSchema,
  sparklinesSchema,
  symbolPatternsSchema,
  watchlistSchema,
  type AlertInput,
  type HistoryRange,
  type PositionInput,
  type WatchlistItem,
} from '@qg/shared';
import { apiRequest } from '@/lib/api';

const ok = z.object({ ok: z.literal(true) });

export const marketKeys = {
  all: ['market'] as const,
  watchlist: ['market', 'watchlist'] as const,
  status: ['market', 'status'] as const,
  search: (q: string) => ['market', 'search', q] as const,
  quote: (symbol: string) => ['market', 'quote', symbol] as const,
  history: (symbol: string, range: HistoryRange) => ['market', 'history', symbol, range] as const,
  sparklines: (symbols: string) => ['market', 'sparklines', symbols] as const,
  news: (symbol: string) => ['market', 'news', symbol] as const,
  patterns: (symbol: string) => ['market', 'patterns', symbol] as const,
  patternScan: ['market', 'patterns', '*'] as const,
  portfolio: ['market', 'portfolio'] as const,
  alerts: (symbol?: string) => ['market', 'alerts', symbol ?? '*'] as const,
};

const enc = encodeURIComponent;

export function useWatchlist() {
  return useQuery({
    queryKey: marketKeys.watchlist,
    queryFn: ({ signal }) => apiRequest('/api/market/watchlist', watchlistSchema, { signal }),
    select: (data) => data.items,
  });
}

export function useMarketStatus() {
  return useQuery({
    queryKey: marketKeys.status,
    queryFn: ({ signal }) => apiRequest('/api/market/status', marketStatusSchema, { signal }),
    refetchInterval: 60_000,
  });
}

export function useSymbolSearch(q: string) {
  return useQuery({
    queryKey: marketKeys.search(q),
    queryFn: ({ signal }) =>
      apiRequest(`/api/market/search?q=${enc(q)}`, searchResultsSchema, { signal }),
    select: (data) => data.results,
    enabled: q.trim().length >= 1,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  });
}

export function useSparklines(symbols: string[]) {
  const key = symbols.join(',');
  return useQuery({
    queryKey: marketKeys.sparklines(key),
    queryFn: ({ signal }) =>
      apiRequest(`/api/market/sparklines?symbols=${enc(key)}`, sparklinesSchema, { signal }),
    select: (data) => data.sparklines,
    enabled: symbols.length > 0,
    refetchInterval: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
}

export function useQuote(symbol: string) {
  return useQuery({
    queryKey: marketKeys.quote(symbol),
    queryFn: ({ signal }) =>
      apiRequest(`/api/market/quotes/${enc(symbol)}`, quoteSchema, { signal }),
    retry: false,
  });
}

export function useHistory(symbol: string, range: HistoryRange) {
  return useQuery({
    queryKey: marketKeys.history(symbol, range),
    queryFn: ({ signal }) =>
      apiRequest(`/api/market/history/${enc(symbol)}?range=${range}`, historySchema, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: range === '1d' ? 60_000 : false,
  });
}

export function useNews(symbol: string) {
  return useQuery({
    queryKey: marketKeys.news(symbol),
    queryFn: ({ signal }) =>
      apiRequest(`/api/market/news/${enc(symbol)}`, newsListSchema, { signal }),
    select: (data) => data.news,
    staleTime: 10 * 60_000,
    refetchInterval: 10 * 60_000,
  });
}

/** Candlestick patterns on the last closed sessions of one symbol. */
export function useSymbolPatterns(symbol: string) {
  return useQuery({
    queryKey: marketKeys.patterns(symbol),
    queryFn: ({ signal }) =>
      apiRequest(`/api/market/patterns/${enc(symbol)}`, symbolPatternsSchema, { signal }),
    staleTime: 15 * 60_000,
  });
}

/** The candlestick scanner on the whole list. */
export function usePatternScan() {
  return useQuery({
    queryKey: marketKeys.patternScan,
    queryFn: ({ signal }) => apiRequest('/api/market/patterns', patternScanSchema, { signal }),
    staleTime: 15 * 60_000,
  });
}

function useInvalidateMarket() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: marketKeys.all });
}

export function useAddToWatchlist() {
  const invalidate = useInvalidateMarket();
  return useMutation({
    mutationFn: (symbol: string) =>
      apiRequest('/api/market/watchlist', watchlistSchema, { method: 'POST', body: { symbol } }),
    onSuccess: invalidate,
  });
}

export function useRemoveFromWatchlist() {
  const invalidate = useInvalidateMarket();
  return useMutation({
    mutationFn: (symbol: string) =>
      apiRequest(`/api/market/watchlist/${enc(symbol)}`, watchlistSchema, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function useReorderWatchlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (symbols: string[]) =>
      apiRequest('/api/market/watchlist-order', watchlistSchema, {
        method: 'PUT',
        body: { symbols },
      }),
    // The list takes the new order at once (a dropped row must not jump back while saving).
    onMutate: (symbols) => {
      queryClient.setQueryData<{ items: WatchlistItem[] }>(marketKeys.watchlist, (data) =>
        data
          ? {
              items: symbols.flatMap((symbol) => {
                const item = data.items.find((entry) => entry.symbol === symbol);
                return item ? [item] : [];
              }),
            }
          : data,
      );
    },
    onError: () => queryClient.invalidateQueries({ queryKey: marketKeys.watchlist }),
    onSuccess: (data) => queryClient.setQueryData(marketKeys.watchlist, data),
  });
}

// --- Portfolio ------------------------------------------------------------------------------

export function usePortfolio() {
  return useQuery({
    queryKey: marketKeys.portfolio,
    queryFn: ({ signal }) => apiRequest('/api/market/portfolio', portfolioSchema, { signal }),
    // Values follow the prices: refreshed every minute (live prices update the rows meanwhile).
    refetchInterval: 60_000,
  });
}

export function useSavePosition() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: number; input: PositionInput }) =>
      id === undefined
        ? apiRequest('/api/market/positions', portfolioSchema, { method: 'POST', body: input })
        : apiRequest(`/api/market/positions/${String(id)}`, portfolioSchema, {
            method: 'PUT',
            body: input,
          }),
    onSuccess: (data) => queryClient.setQueryData(marketKeys.portfolio, data),
  });
}

export function useDeletePosition() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/api/market/positions/${String(id)}`, portfolioSchema, { method: 'DELETE' }),
    onSuccess: (data) => queryClient.setQueryData(marketKeys.portfolio, data),
  });
}

// --- Alerts ---------------------------------------------------------------------------------

export function useAlerts(symbol?: string) {
  return useQuery({
    queryKey: marketKeys.alerts(symbol),
    queryFn: ({ signal }) =>
      apiRequest(`/api/market/alerts${symbol ? `?symbol=${enc(symbol)}` : ''}`, alertListSchema, {
        signal,
      }),
    select: (data) => data.alerts,
  });
}

export function useCreateAlert() {
  const invalidate = useInvalidateMarket();
  return useMutation({
    mutationFn: (input: AlertInput) =>
      apiRequest('/api/market/alerts', alertSchema, { method: 'POST', body: input }),
    onSuccess: invalidate,
  });
}

export function useToggleAlert() {
  const invalidate = useInvalidateMarket();
  return useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) =>
      apiRequest(`/api/market/alerts/${String(id)}/active`, alertSchema, {
        method: 'PUT',
        body: { active },
      }),
    onSuccess: invalidate,
  });
}

export function useDeleteAlert() {
  const invalidate = useInvalidateMarket();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/api/market/alerts/${String(id)}`, ok, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}
