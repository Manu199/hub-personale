import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  cardListSchema,
  cardSchema,
  reviewAnswerResultSchema,
  reviewQueueSchema,
  reviewSettingsSchema,
  reviewStatsSchema,
  reviewUndoResultSchema,
  type CardContent,
  type ReviewRating,
  type ReviewSettings,
} from '@qg/shared';
import { apiRequest } from '@/lib/api';

const ok = z.object({ ok: z.literal(true) });

export interface CardFilter {
  entryId?: string;
  tag?: string;
  q?: string;
}

export const reviewKeys = {
  all: ['review'] as const,
  queue: (tag: string | null) => ['review', 'queue', tag] as const,
  cards: (filter: CardFilter) => ['review', 'cards', filter] as const,
  stats: ['review', 'stats'] as const,
  settings: ['review', 'settings'] as const,
};

/** The counts also appear on the Home. */
function useInvalidateReview() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: reviewKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['home'] }),
    ]);
}

export function useReviewQueue(tag: string | null) {
  return useQuery({
    queryKey: reviewKeys.queue(tag),
    queryFn: ({ signal }) =>
      apiRequest(
        `/api/review/queue${tag ? `?tag=${encodeURIComponent(tag)}` : ''}`,
        reviewQueueSchema,
        { signal },
      ),
  });
}

export function useAnswerCard() {
  const invalidate = useInvalidateReview();
  return useMutation({
    mutationFn: ({
      id,
      rating,
      durationMs,
    }: {
      id: number;
      rating: ReviewRating;
      durationMs: number;
    }) =>
      apiRequest(`/api/review/cards/${String(id)}/answer`, reviewAnswerResultSchema, {
        method: 'POST',
        body: { rating, durationMs },
      }),
    onSuccess: invalidate,
  });
}

export function useUndoReview() {
  const invalidate = useInvalidateReview();
  return useMutation({
    mutationFn: () => apiRequest('/api/review/undo', reviewUndoResultSchema, { method: 'POST' }),
    onSuccess: invalidate,
  });
}

export function useReviewStats() {
  return useQuery({
    queryKey: reviewKeys.stats,
    queryFn: ({ signal }) => apiRequest('/api/review/stats', reviewStatsSchema, { signal }),
  });
}

export function useReviewSettings() {
  return useQuery({
    queryKey: reviewKeys.settings,
    queryFn: ({ signal }) => apiRequest('/api/review/settings', reviewSettingsSchema, { signal }),
  });
}

export function useSaveReviewSettings() {
  const invalidate = useInvalidateReview();
  return useMutation({
    mutationFn: (settings: ReviewSettings) =>
      apiRequest('/api/review/settings', reviewSettingsSchema, { method: 'PUT', body: settings }),
    onSuccess: invalidate,
  });
}

export function useCards(filter: CardFilter, enabled = true) {
  return useQuery({
    queryKey: reviewKeys.cards(filter),
    queryFn: ({ signal }) => {
      const params = new URLSearchParams();
      if (filter.entryId) params.set('entryId', filter.entryId);
      if (filter.tag) params.set('tag', filter.tag);
      if (filter.q) params.set('q', filter.q);
      const query = params.toString();
      return apiRequest(`/api/review/cards${query ? `?${query}` : ''}`, cardListSchema, {
        signal,
      });
    },
    select: (data) => data.cards,
    enabled,
  });
}

export function useCreateCards() {
  const invalidate = useInvalidateReview();
  return useMutation({
    mutationFn: (input: CardContent & { entryId: string }) =>
      apiRequest('/api/review/cards', cardListSchema, { method: 'POST', body: input }),
    onSuccess: invalidate,
  });
}

export function useUpdateCards() {
  const invalidate = useInvalidateReview();
  return useMutation({
    mutationFn: ({ id, content }: { id: number; content: CardContent }) =>
      apiRequest(`/api/review/cards/${String(id)}`, cardListSchema, {
        method: 'PUT',
        body: content,
      }),
    onSuccess: invalidate,
  });
}

export function useSuspendCard() {
  const invalidate = useInvalidateReview();
  return useMutation({
    mutationFn: ({ id, suspended }: { id: number; suspended: boolean }) =>
      apiRequest(`/api/review/cards/${String(id)}/suspended`, cardSchema, {
        method: 'PUT',
        body: { suspended },
      }),
    onSuccess: invalidate,
  });
}

/** Deletes the card (all the cards of its cloze text). */
export function useDeleteCard() {
  const invalidate = useInvalidateReview();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/api/review/cards/${String(id)}`, ok, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}
