import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  bookmarkListSchema,
  bookmarkSchema,
  type BookmarkInput,
  type BookmarkStatus,
  type BookmarkUpdate,
} from '@qg/shared';
import { apiRequest } from '@/lib/api';

const ok = z.object({ ok: z.literal(true) });

export const bookmarkKeys = {
  all: ['bookmarks'] as const,
  list: (status: BookmarkStatus, tag: string, q: string) =>
    ['bookmarks', 'list', status, tag, q] as const,
};

export function bookmarkImageUrl(id: number): string {
  return `/api/bookmarks/${String(id)}/image`;
}

/** Bookmarks also appear on the Home ("Da leggere") and in the global search. */
function useInvalidateBookmarks() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: bookmarkKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['home'] }),
      queryClient.invalidateQueries({ queryKey: ['search'] }),
    ]);
}

export function useBookmarks(status: BookmarkStatus, tag: string, q: string) {
  return useQuery({
    queryKey: bookmarkKeys.list(status, tag, q),
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ status });
      if (tag) params.set('tag', tag);
      if (q) params.set('q', q);
      return apiRequest(`/api/bookmarks?${params.toString()}`, bookmarkListSchema, { signal });
    },
    placeholderData: keepPreviousData,
  });
}

export function useCreateBookmark() {
  const invalidate = useInvalidateBookmarks();
  return useMutation({
    mutationFn: (input: BookmarkInput) =>
      apiRequest('/api/bookmarks', bookmarkSchema, { method: 'POST', body: input }),
    onSuccess: invalidate,
  });
}

export function useReorderBookmarks() {
  const invalidate = useInvalidateBookmarks();
  return useMutation({
    mutationFn: (ids: number[]) =>
      apiRequest('/api/bookmarks/order', ok, { method: 'PUT', body: { ids } }),
    onSuccess: invalidate,
  });
}

export function useUpdateBookmark() {
  const invalidate = useInvalidateBookmarks();
  return useMutation({
    mutationFn: ({ id, update }: { id: number; update: BookmarkUpdate }) =>
      apiRequest(`/api/bookmarks/${String(id)}`, bookmarkSchema, { method: 'PUT', body: update }),
    onSuccess: invalidate,
  });
}

export function useRefreshBookmark() {
  const invalidate = useInvalidateBookmarks();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/api/bookmarks/${String(id)}/refresh`, bookmarkSchema, { method: 'POST' }),
    onSuccess: invalidate,
  });
}

export function useDeleteBookmark() {
  const invalidate = useInvalidateBookmarks();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/api/bookmarks/${String(id)}`, ok, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}
