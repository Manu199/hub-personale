import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  taskListSchema,
  taskProjectsSchema,
  taskSchema,
  type TaskInput,
  type TaskUpdate,
} from '@qg/shared';
import { apiRequest } from '@/lib/api';
import { motionOff } from '@/lib/qg-motion';

/** Struck through, then folded away. */
const FAREWELL_MS = 1000;

const ok = z.object({ ok: z.literal(true) });

export const taskKeys = {
  all: ['tasks'] as const,
  list: (status: 'open' | 'done', project: string | null) =>
    ['tasks', 'list', status, project] as const,
  projects: ['tasks', 'projects'] as const,
};

/** Dated to-do also appear in the calendar. */
function useInvalidateTasks() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: taskKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['calendar'] }),
    ]);
}

export function useTasks(status: 'open' | 'done', project: string | null) {
  return useQuery({
    queryKey: taskKeys.list(status, project),
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ status });
      if (project !== null) params.set('project', project);
      return apiRequest(`/api/tasks?${params.toString()}`, taskListSchema, { signal });
    },
    select: (data) => data.tasks,
  });
}

export function useTaskProjects() {
  return useQuery({
    queryKey: taskKeys.projects,
    queryFn: ({ signal }) => apiRequest('/api/tasks/projects', taskProjectsSchema, { signal }),
    select: (data) => data.projects,
  });
}

export function useCreateTask() {
  const invalidate = useInvalidateTasks();
  return useMutation({
    mutationFn: (input: TaskInput) =>
      apiRequest('/api/tasks', taskSchema, { method: 'POST', body: input }),
    onSuccess: invalidate,
  });
}

export function useUpdateTask() {
  const invalidate = useInvalidateTasks();
  return useMutation({
    mutationFn: ({ uid, input }: { uid: string; input: TaskUpdate }) =>
      apiRequest(`/api/tasks/${encodeURIComponent(uid)}`, taskSchema, {
        method: 'PUT',
        body: input,
      }),
    onSuccess: invalidate,
  });
}

/** `linger`: the refreshed list waits for the row's farewell animation (see `useTickOff`). */
export function useCompleteTask({ linger = false } = {}) {
  const invalidate = useInvalidateTasks();
  return useMutation({
    mutationFn: ({ uid, completed }: { uid: string; completed: boolean }) =>
      apiRequest(`/api/tasks/${encodeURIComponent(uid)}/completed`, taskSchema, {
        method: 'PUT',
        body: { completed },
      }),
    onSuccess: async (_task, { completed }) => {
      if (linger && completed && !motionOff()) {
        await new Promise((resolve) => setTimeout(resolve, FAREWELL_MS));
      }
      await invalidate();
    },
  });
}

/** Order chosen by dragging: one group of the list, or the subtasks of a task. */
export function useReorderTasks() {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateTasks();
  return useMutation({
    mutationFn: (uids: string[]) =>
      apiRequest('/api/tasks/order', ok, { method: 'PUT', body: { uids } }),
    onSuccess: () =>
      Promise.all([invalidate(), queryClient.invalidateQueries({ queryKey: ['home'] })]),
  });
}

export function useDeleteTask() {
  const invalidate = useInvalidateTasks();
  return useMutation({
    mutationFn: (uid: string) =>
      apiRequest(`/api/tasks/${encodeURIComponent(uid)}`, ok, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function useRestoreTask() {
  const invalidate = useInvalidateTasks();
  return useMutation({
    mutationFn: (uid: string) =>
      apiRequest(`/api/tasks/${encodeURIComponent(uid)}/restore`, ok, { method: 'POST' }),
    onSuccess: invalidate,
  });
}
