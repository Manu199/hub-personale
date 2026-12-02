import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  attachmentListSchema,
  driveEntrySchema,
  driveListSchema,
  driveStatusSchema,
  quickFoldersSchema,
  shareListSchema,
  shareSchema,
  type MoveInput,
  type QuickFolder,
  type ShareInput,
} from '@qg/shared';
import { apiRequest } from '@/lib/api';

const ok = z.object({ ok: z.literal(true) });

export const driveKeys = {
  all: ['drive'] as const,
  status: ['drive', 'status'] as const,
  list: (path: string) => ['drive', 'list', path] as const,
  shares: (path: string) => ['drive', 'shares', path] as const,
  quickFolders: ['drive', 'quick-folders'] as const,
  attachments: (entryUid: string) => ['drive', 'attachments', entryUid] as const,
};

/** URL of a file through QG (the browser never talks to Nextcloud). */
export function fileUrl(path: string, inline = false): string {
  return `/api/drive/file?path=${encodeURIComponent(path)}${inline ? '&inline=1' : ''}`;
}

export function previewUrl(path: string, size = 256): string {
  return `/api/drive/preview?path=${encodeURIComponent(path)}&size=${String(size)}`;
}

export function useDriveStatus() {
  return useQuery({
    queryKey: driveKeys.status,
    queryFn: ({ signal }) => apiRequest('/api/drive/status', driveStatusSchema, { signal }),
    // While Nextcloud is down, notice quickly when it is back.
    refetchInterval: (query) => (query.state.data?.online === false ? 15_000 : 60_000),
  });
}

export function useDriveList(path: string, enabled = true) {
  return useQuery({
    queryKey: driveKeys.list(path),
    queryFn: ({ signal }) =>
      apiRequest(`/api/drive/list?path=${encodeURIComponent(path)}`, driveListSchema, { signal }),
    placeholderData: keepPreviousData,
    enabled,
    retry: false,
  });
}

function useInvalidateDrive() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: driveKeys.all });
}

export function useCreateFolder() {
  const invalidate = useInvalidateDrive();
  return useMutation({
    mutationFn: (body: { parent: string; name: string }) =>
      apiRequest('/api/drive/folders', driveEntrySchema, { method: 'POST', body }),
    onSuccess: invalidate,
  });
}

export function useMoveItem() {
  const invalidate = useInvalidateDrive();
  return useMutation({
    mutationFn: (body: MoveInput) =>
      apiRequest('/api/drive/move', driveEntrySchema, { method: 'POST', body }),
    onSuccess: invalidate,
  });
}

export function useDeleteItem() {
  const invalidate = useInvalidateDrive();
  return useMutation({
    mutationFn: (path: string) =>
      apiRequest(`/api/drive/item?path=${encodeURIComponent(path)}`, ok, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function useShares(path: string) {
  return useQuery({
    queryKey: driveKeys.shares(path),
    queryFn: ({ signal }) =>
      apiRequest(`/api/drive/shares?path=${encodeURIComponent(path)}`, shareListSchema, { signal }),
    select: (data) => data.shares,
  });
}

export function useCreateShare() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ShareInput) =>
      apiRequest('/api/drive/shares', shareSchema, { method: 'POST', body }),
    onSuccess: (_share, body) =>
      queryClient.invalidateQueries({ queryKey: driveKeys.shares(body.path) }),
  });
}

export function useDeleteShare(path: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/drive/shares/${encodeURIComponent(id)}`, ok, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: driveKeys.shares(path) }),
  });
}

export function useQuickFolders() {
  return useQuery({
    queryKey: driveKeys.quickFolders,
    queryFn: ({ signal }) => apiRequest('/api/drive/quick-folders', quickFoldersSchema, { signal }),
    select: (data) => data.folders,
  });
}

export function useSaveQuickFolders() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (folders: QuickFolder[]) =>
      apiRequest('/api/drive/quick-folders', quickFoldersSchema, {
        method: 'PUT',
        body: { folders },
      }),
    onSuccess: (data) => queryClient.setQueryData(driveKeys.quickFolders, data),
  });
}

// --- Diary attachments ----------------------------------------------------------------------

export function useAttachments(entryUid: string) {
  return useQuery({
    queryKey: driveKeys.attachments(entryUid),
    queryFn: ({ signal }) =>
      apiRequest(
        `/api/diary/entries/${encodeURIComponent(entryUid)}/attachments`,
        attachmentListSchema,
        { signal },
      ),
    select: (data) => data.attachments,
  });
}

export function useDeleteAttachment(entryUid: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/api/diary/attachments/${String(id)}`, ok, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: driveKeys.attachments(entryUid) }),
  });
}

export function attachmentUrl(id: number, inline = false): string {
  return `/api/diary/attachments/${String(id)}${inline ? '?inline=1' : ''}`;
}
