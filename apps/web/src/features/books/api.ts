import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  bookBookmarksSchema,
  bookDetailSchema,
  bookLinkSchema,
  bookListSchema,
  currentBookSchema,
  type BookBookmarkInput,
  type BookDetail,
  type BookProgress,
} from '@qg/shared';
import { apiRequest } from '@/lib/api';

export const bookKeys = {
  list: ['books'] as const,
  /** Under "books": saving the page reached refreshes it too. */
  current: ['books', 'current'] as const,
  detail: (id: string) => ['book', id] as const,
};

const url = (id: number | string, rest = '') => `/api/books/${encodeURIComponent(id)}${rest}`;

export function useBooks() {
  return useQuery({
    queryKey: bookKeys.list,
    queryFn: ({ signal }) => apiRequest('/api/books', bookListSchema, { signal }),
    select: (data) => data.books,
    retry: false,
  });
}

/** The server downloads the PDF: the page only sends its address. */
export function useAddBookFromLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (link: string) =>
      apiRequest('/api/books/link', bookLinkSchema, { method: 'POST', body: { url: link } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: bookKeys.list }),
  });
}

/** The book to go on with, for the Home: null when none is started. */
export function useCurrentBook() {
  return useQuery({
    queryKey: bookKeys.current,
    queryFn: ({ signal }) => apiRequest('/api/books/current', currentBookSchema, { signal }),
    select: (data) => data.book,
    staleTime: 60_000,
    retry: false,
  });
}

/** Takes that book off the Home until it is opened again. */
export function useHideCurrentBook() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiRequest('/api/books/current', z.object({ ok: z.literal(true) }), { method: 'DELETE' }),
    onSuccess: async () => {
      // An answer asked before the tap must not bring the book back.
      await queryClient.cancelQueries({ queryKey: bookKeys.current });
      queryClient.setQueryData(bookKeys.current, { book: null });
    },
  });
}

/** Asked again at every opening: the page may have been reached on another device. */
export function useBook(id: string) {
  return useQuery({
    queryKey: bookKeys.detail(id),
    queryFn: ({ signal }) => apiRequest(url(id), bookDetailSchema, { signal }),
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });
}

export function saveProgress(id: number, progress: BookProgress) {
  return apiRequest(url(id, '/progress'), z.object({ ok: z.literal(true) }), {
    method: 'PUT',
    body: progress,
  });
}

function useBookmarksMutation<T>(
  id: number,
  send: (input: T) => Promise<Pick<BookDetail, 'bookmarks'>>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: ({ bookmarks }) => {
      queryClient.setQueryData<BookDetail>(
        bookKeys.detail(String(id)),
        (book) => book && { ...book, bookmarks },
      );
    },
  });
}

/** A page has one bookmark: saving it again replaces the note. */
export function useSaveBookmark(id: number) {
  return useBookmarksMutation(id, (bookmark: BookBookmarkInput) =>
    apiRequest(url(id, '/bookmarks'), bookBookmarksSchema, { method: 'POST', body: bookmark }),
  );
}

export function useDeleteBookmark(id: number) {
  return useBookmarksMutation(id, (bookmarkId: number) =>
    apiRequest(url(id, `/bookmarks/${String(bookmarkId)}`), bookBookmarksSchema, {
      method: 'DELETE',
    }),
  );
}
