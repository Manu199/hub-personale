import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  calendarListSchema,
  calendarSchema,
  calendarTrashSchema,
  eventDetailSchema,
  icsFeedCreatedSchema,
  icsFeedListSchema,
  icsFeedSchema,
  occurrenceListSchema,
  timetableResponseSchema,
  type CalendarInput,
  type EditScope,
  type EventInput,
  type EventUpdate,
  type IcsFeedInput,
  type TimetableInput,
} from '@qg/shared';
import { apiRequest } from '@/lib/api';

const ok = z.object({ ok: z.literal(true) });

export const calendarKeys = {
  all: ['calendar'] as const,
  calendars: ['calendar', 'calendars'] as const,
  occurrences: (from: string, to: string) => ['calendar', 'occurrences', from, to] as const,
  event: (uid: string, recurrenceId: string | null) =>
    ['calendar', 'event', uid, recurrenceId] as const,
  trash: ['calendar', 'trash'] as const,
  feeds: ['calendar', 'feeds'] as const,
  timetable: ['calendar', 'timetable'] as const,
};

/** Calendar data also feeds the to-do pages (dated to-do) and vice versa. */
function useInvalidateCalendar() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: calendarKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
    ]);
}

// --- Calendars ------------------------------------------------------------------------------

export function useCalendars() {
  return useQuery({
    queryKey: calendarKeys.calendars,
    queryFn: ({ signal }) => apiRequest('/api/calendar/calendars', calendarListSchema, { signal }),
    select: (data) => data.calendars,
    staleTime: 5 * 60_000,
  });
}

export function useSaveCalendar() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({ id, input }: { id?: number; input: CalendarInput }) =>
      id === undefined
        ? apiRequest('/api/calendar/calendars', calendarSchema, { method: 'POST', body: input })
        : apiRequest(`/api/calendar/calendars/${String(id)}`, calendarSchema, {
            method: 'PUT',
            body: input,
          }),
    onSuccess: invalidate,
  });
}

export function useDeleteCalendar() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({ id, moveTo }: { id: number; moveTo?: number }) =>
      apiRequest(
        `/api/calendar/calendars/${String(id)}${moveTo === undefined ? '' : `?moveTo=${String(moveTo)}`}`,
        ok,
        { method: 'DELETE' },
      ),
    onSuccess: invalidate,
  });
}

export function useReorderCalendars() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: (ids: number[]) =>
      apiRequest('/api/calendar/calendars-order', calendarListSchema, {
        method: 'PUT',
        body: { ids },
      }),
    onSuccess: invalidate,
  });
}

// --- Occurrences and events -----------------------------------------------------------------

/** Events and dated to-do between two local dates (`to` exclusive). */
export function useOccurrences(range: { from: string; to: string } | null) {
  return useQuery({
    queryKey: calendarKeys.occurrences(range?.from ?? '', range?.to ?? ''),
    queryFn: ({ signal }) =>
      apiRequest(
        `/api/calendar/occurrences?from=${range?.from ?? ''}&to=${range?.to ?? ''}`,
        occurrenceListSchema,
        { signal },
      ),
    enabled: range !== null,
    // Moving between months keeps the previous events on screen until the new ones arrive.
    placeholderData: keepPreviousData,
  });
}

export function useEventDetail(uid: string | null, recurrenceId: string | null) {
  return useQuery({
    queryKey: calendarKeys.event(uid ?? '', recurrenceId),
    queryFn: ({ signal }) =>
      apiRequest(
        `/api/calendar/events/${encodeURIComponent(uid ?? '')}${
          recurrenceId ? `?recurrenceId=${encodeURIComponent(recurrenceId)}` : ''
        }`,
        eventDetailSchema,
        { signal },
      ),
    enabled: uid !== null,
  });
}

export function useCreateEvent() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: (input: EventInput) =>
      apiRequest('/api/calendar/events', eventDetailSchema, { method: 'POST', body: input }),
    onSuccess: invalidate,
  });
}

export function useUpdateEvent() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({ uid, input }: { uid: string; input: EventUpdate }) =>
      apiRequest(`/api/calendar/events/${encodeURIComponent(uid)}`, eventDetailSchema, {
        method: 'PUT',
        body: input,
      }),
    onSuccess: invalidate,
  });
}

export function useDeleteEvent() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({
      uid,
      scope,
      recurrenceId,
    }: {
      uid: string;
      scope: EditScope;
      recurrenceId: string | null;
    }) => {
      const params = new URLSearchParams({ scope });
      if (recurrenceId) params.set('recurrenceId', recurrenceId);
      return apiRequest(
        `/api/calendar/events/${encodeURIComponent(uid)}?${params.toString()}`,
        ok,
        { method: 'DELETE' },
      );
    },
    onSuccess: invalidate,
  });
}

// --- Trash ----------------------------------------------------------------------------------

export function useCalendarTrash() {
  return useQuery({
    queryKey: calendarKeys.trash,
    queryFn: ({ signal }) => apiRequest('/api/calendar/trash', calendarTrashSchema, { signal }),
  });
}

export function useTrashAction() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({
      kind,
      uid,
      action,
    }: {
      kind: 'event' | 'task';
      uid: string;
      action: 'restore' | 'purge';
    }) => {
      const id = encodeURIComponent(uid);
      if (kind === 'event') {
        return action === 'restore'
          ? apiRequest(`/api/calendar/events/${id}/restore`, ok, { method: 'POST' })
          : apiRequest(`/api/calendar/trash/events/${id}`, ok, { method: 'DELETE' });
      }
      return action === 'restore'
        ? apiRequest(`/api/tasks/${id}/restore`, ok, { method: 'POST' })
        : apiRequest(`/api/tasks/${id}/purge`, ok, { method: 'DELETE' });
    },
    onSuccess: invalidate,
  });
}

export function useEmptyCalendarTrash() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: () =>
      apiRequest('/api/calendar/trash', z.object({ deleted: z.number() }), { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

// --- .ics feeds -----------------------------------------------------------------------------

export function useFeeds() {
  return useQuery({
    queryKey: calendarKeys.feeds,
    queryFn: ({ signal }) => apiRequest('/api/calendar/feeds', icsFeedListSchema, { signal }),
    select: (data) => data.feeds,
  });
}

export function useCreateFeed() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: IcsFeedInput) =>
      apiRequest('/api/calendar/feeds', icsFeedCreatedSchema, { method: 'POST', body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: calendarKeys.feeds }),
  });
}

export function useUpdateFeed() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: IcsFeedInput }) =>
      apiRequest(`/api/calendar/feeds/${String(id)}`, icsFeedSchema, {
        method: 'PUT',
        body: input,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: calendarKeys.feeds }),
  });
}

export function useRegenerateFeed() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/api/calendar/feeds/${String(id)}/regenerate`, icsFeedCreatedSchema, {
        method: 'POST',
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: calendarKeys.feeds }),
  });
}

export function useRevokeFeed() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/api/calendar/feeds/${String(id)}`, ok, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: calendarKeys.feeds }),
  });
}

// --- School timetable -----------------------------------------------------------------------

export function useTimetable() {
  return useQuery({
    queryKey: calendarKeys.timetable,
    queryFn: ({ signal }) =>
      apiRequest('/api/calendar/timetable', timetableResponseSchema, { signal }),
    select: (data) => data.timetable,
  });
}

export function useSaveTimetable() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: (input: TimetableInput) =>
      apiRequest('/api/calendar/timetable', timetableResponseSchema, {
        method: 'PUT',
        body: input,
      }),
    onSuccess: invalidate,
  });
}

export function useDeleteTimetable() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: () => apiRequest('/api/calendar/timetable', ok, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}
