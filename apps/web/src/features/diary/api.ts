import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { z } from 'zod';
import {
  CSRF_HEADER,
  apiErrorSchema,
  categoryListSchema,
  categorySchema,
  entryDetailSchema,
  entryPageSchema,
  heatmapSchema,
  importReportSchema,
  savedFilterListSchema,
  savedFilterSchema,
  tagListSchema,
  titleSuggestionsSchema,
  vaultRecoveryKeySchema,
  vaultStatusSchema,
  type CategoryInput,
  type EntryFilter,
  type EntryInput,
  type EntryUpdate,
  type VaultUnlock,
} from '@qg/shared';
import { ApiError, apiRequest } from '@/lib/api';

const ok = z.object({ ok: z.literal(true) });

export const diaryKeys = {
  all: ['diary'] as const,
  categories: ['diary', 'categories'] as const,
  entries: ['diary', 'entries'] as const,
  list: (filter: EntryFilter, trash: boolean) =>
    ['diary', 'entries', 'list', filter, trash] as const,
  entry: (id: string) => ['diary', 'entries', 'detail', id] as const,
  tags: ['diary', 'tags'] as const,
  heatmap: (from: string, to: string) => ['diary', 'heatmap', from, to] as const,
  filters: ['diary', 'filters'] as const,
  vault: ['diary', 'vault'] as const,
};

/** Builds `?q=…&tag=…` from a filter, skipping empty values. */
export function filterToQuery(filter: EntryFilter): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filter)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  return params;
}

// --- Categories -----------------------------------------------------------------------------

export function useCategories() {
  return useQuery({
    queryKey: diaryKeys.categories,
    queryFn: ({ signal }) => apiRequest('/api/diary/categories', categoryListSchema, { signal }),
    select: (data) => data.categories,
    staleTime: 5 * 60_000,
  });
}

function useInvalidateDiary() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: diaryKeys.all });
}

export function useSaveCategory() {
  const invalidate = useInvalidateDiary();
  return useMutation({
    mutationFn: ({ id, input }: { id?: number; input: CategoryInput }) =>
      id === undefined
        ? apiRequest('/api/diary/categories', categorySchema, { method: 'POST', body: input })
        : apiRequest(`/api/diary/categories/${String(id)}`, categorySchema, {
            method: 'PUT',
            body: input,
          }),
    onSuccess: invalidate,
  });
}

export function useReorderCategories() {
  const invalidate = useInvalidateDiary();
  return useMutation({
    mutationFn: (ids: number[]) =>
      apiRequest('/api/diary/categories-order', categoryListSchema, {
        method: 'PUT',
        body: { ids },
      }),
    onSuccess: invalidate,
  });
}

export function useDeleteCategory() {
  const invalidate = useInvalidateDiary();
  return useMutation({
    mutationFn: ({ id, moveTo }: { id: number; moveTo?: number }) =>
      apiRequest(
        `/api/diary/categories/${String(id)}${moveTo === undefined ? '' : `?moveTo=${String(moveTo)}`}`,
        ok,
        { method: 'DELETE' },
      ),
    onSuccess: invalidate,
  });
}

// --- Entries --------------------------------------------------------------------------------

export function useEntries(filter: EntryFilter, trash = false) {
  return useInfiniteQuery({
    queryKey: diaryKeys.list(filter, trash),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => {
      const params = filterToQuery(filter);
      if (trash) params.set('trash', 'true');
      if (pageParam) params.set('cursor', pageParam);
      return apiRequest(`/api/diary/entries?${params.toString()}`, entryPageSchema, { signal });
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    // Typing in the search box keeps the previous results visible until the new ones arrive.
    placeholderData: keepPreviousData,
  });
}

export function useEntry(id: string | undefined) {
  return useQuery({
    queryKey: diaryKeys.entry(id ?? ''),
    queryFn: ({ signal }) =>
      apiRequest(`/api/diary/entries/${encodeURIComponent(id ?? '')}`, entryDetailSchema, {
        signal,
      }),
    enabled: id !== undefined,
  });
}

export function useCreateEntry() {
  const invalidate = useInvalidateDiary();
  return useMutation({
    mutationFn: (input: EntryInput) =>
      apiRequest('/api/diary/entries', entryDetailSchema, { method: 'POST', body: input }),
    onSuccess: invalidate,
  });
}

export function useUpdateEntry(id: string) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateDiary();
  return useMutation({
    mutationFn: (input: EntryUpdate) =>
      apiRequest(`/api/diary/entries/${encodeURIComponent(id)}`, entryDetailSchema, {
        method: 'PUT',
        body: input,
      }),
    onSuccess: async (entry) => {
      queryClient.setQueryData(diaryKeys.entry(id), entry);
      await invalidate();
    },
  });
}

/** Trash actions share one hook: move to trash, restore, delete for good. */
export function useEntryAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'trash' | 'restore' | 'purge' }) => {
      const encoded = encodeURIComponent(id);
      if (action === 'trash')
        return apiRequest(`/api/diary/entries/${encoded}`, ok, { method: 'DELETE' });
      if (action === 'restore') {
        return apiRequest(`/api/diary/entries/${encoded}/restore`, ok, { method: 'POST' });
      }
      return apiRequest(`/api/diary/trash/${encoded}`, ok, { method: 'DELETE' });
    },
    onSuccess: (_result, { id, action }) => {
      // A purged entry no longer exists: drop it instead of refetching a 404, which would
      // replace the page before the caller can navigate away.
      if (action === 'purge') queryClient.removeQueries({ queryKey: diaryKeys.entry(id) });
      return queryClient.invalidateQueries({ queryKey: diaryKeys.all });
    },
  });
}

export function useEmptyTrash() {
  const invalidate = useInvalidateDiary();
  return useMutation({
    mutationFn: () =>
      apiRequest('/api/diary/trash', z.object({ deleted: z.number() }), { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

// --- Tags, titles, heatmap, filters ---------------------------------------------------------

export function useTags() {
  return useQuery({
    queryKey: diaryKeys.tags,
    queryFn: ({ signal }) => apiRequest('/api/diary/tags', tagListSchema, { signal }),
    select: (data) => data.tags,
  });
}

/** Titles matching `q`, for the [[link]] autocompletion in the editor. */
export async function fetchTitleSuggestions(q: string) {
  const data = await apiRequest(
    `/api/diary/titles?q=${encodeURIComponent(q)}`,
    titleSuggestionsSchema,
  );
  return data.titles;
}

export function useHeatmap(from: string, to: string) {
  return useQuery({
    queryKey: diaryKeys.heatmap(from, to),
    queryFn: ({ signal }) =>
      apiRequest(`/api/diary/heatmap?from=${from}&to=${to}`, heatmapSchema, { signal }),
  });
}

export function useSavedFilters() {
  return useQuery({
    queryKey: diaryKeys.filters,
    queryFn: ({ signal }) => apiRequest('/api/diary/filters', savedFilterListSchema, { signal }),
    select: (data) => data.filters,
  });
}

export function useSaveFilter() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; filter: EntryFilter }) =>
      apiRequest('/api/diary/filters', savedFilterSchema, { method: 'POST', body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: diaryKeys.filters }),
  });
}

export function useDeleteFilter() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/api/diary/filters/${String(id)}`, ok, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: diaryKeys.filters }),
  });
}

// --- Vault ----------------------------------------------------------------------------------

export function useVaultStatus() {
  return useQuery({
    queryKey: diaryKeys.vault,
    queryFn: ({ signal }) => apiRequest('/api/diary/vault', vaultStatusSchema, { signal }),
    // The server locks the vault after 10 idle minutes: keep the indicator honest.
    refetchInterval: 60_000,
  });
}

/** Any vault change can reveal or hide private content everywhere. */
function useVaultMutation<TBody, TResult>(run: (body: TBody) => Promise<TResult>) {
  const invalidate = useInvalidateDiary();
  return useMutation({ mutationFn: run, onSuccess: invalidate });
}

export const useVaultSetup = () =>
  useVaultMutation((passphrase: string) =>
    apiRequest('/api/diary/vault/setup', vaultRecoveryKeySchema, {
      method: 'POST',
      body: { passphrase },
    }),
  );

export const useVaultUnlock = () =>
  useVaultMutation((body: VaultUnlock) =>
    apiRequest('/api/diary/vault/unlock', vaultStatusSchema, { method: 'POST', body }),
  );

export const useVaultLock = () =>
  useVaultMutation(() =>
    apiRequest('/api/diary/vault/lock', vaultStatusSchema, { method: 'POST' }),
  );

export const useVaultChangePassphrase = () =>
  useVaultMutation((newPassphrase: string) =>
    apiRequest('/api/diary/vault/passphrase', ok, { method: 'POST', body: { newPassphrase } }),
  );

export const useVaultNewRecoveryKey = () =>
  useVaultMutation(() =>
    apiRequest('/api/diary/vault/recovery-key', vaultRecoveryKeySchema, { method: 'POST' }),
  );

// --- Export / import ------------------------------------------------------------------------

/** Turns a failed binary request into the same ApiError that apiRequest throws. */
async function errorFromResponse(response: Response, fallback: string): Promise<ApiError> {
  const payload: unknown = await response.json().catch(() => undefined);
  const parsed = apiErrorSchema.safeParse(payload);
  return parsed.success
    ? new ApiError(response.status, parsed.data.error.code, parsed.data.error.message)
    : new ApiError(response.status, 'BAD_REQUEST', fallback);
}

async function binaryFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { credentials: 'same-origin', ...init });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Impossibile contattare il server. Controlla la connessione.',
    );
  }
}

/** Downloads the ZIP through fetch (the session cookie is sent, nothing ends up in the URL). */
export async function downloadExport(privateEntries: 'encrypted' | 'plain' | 'skip') {
  const response = await binaryFetch(`/api/diary/export?privateEntries=${privateEntries}`, {});
  if (!response.ok) throw await errorFromResponse(response, 'Esportazione non riuscita.');
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'qg-diario.zip';
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
  return filename;
}

export function useImportDiary() {
  const invalidate = useInvalidateDiary();
  return useMutation({
    mutationFn: async (file: File) => {
      const response = await binaryFetch('/api/diary/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/zip', [CSRF_HEADER]: '1' },
        body: file,
      });
      if (!response.ok) throw await errorFromResponse(response, 'Importazione non riuscita.');
      return importReportSchema.parse(await response.json());
    },
    onSuccess: invalidate,
  });
}
