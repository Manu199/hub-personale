import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { ENTRY_FLAG_FILTERS, type EntryFilter } from '@qg/shared';

/**
 * The timeline filter lives in the URL (?q=…&tag=…&categoryId=…), so it survives reloads, can be
 * bookmarked and works with the browser's back button.
 */
export function useDiaryFilter() {
  const [params, setParams] = useSearchParams();

  const filter = useMemo<EntryFilter>(() => {
    const result: EntryFilter = {};
    const q = params.get('q')?.trim();
    if (q) result.q = q;
    const categoryId = Number(params.get('categoryId'));
    if (Number.isInteger(categoryId) && categoryId > 0) result.categoryId = categoryId;
    const tag = params.get('tag')?.trim();
    if (tag) result.tag = tag;
    const flag = params.get('flag');
    if (flag && (ENTRY_FLAG_FILTERS as readonly string[]).includes(flag)) {
      result.flag = flag as EntryFilter['flag'];
    }
    for (const key of ['from', 'to'] as const) {
      const value = params.get(key);
      if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) result[key] = value;
    }
    return result;
  }, [params]);

  const setFilter = useCallback(
    (next: EntryFilter, options: { replace?: boolean } = {}) => {
      const search = new URLSearchParams();
      for (const [key, value] of Object.entries(next)) {
        if (value !== undefined && value !== '') search.set(key, String(value));
      }
      setParams(search, { replace: options.replace ?? false });
    },
    [setParams],
  );

  const isFiltered = Object.keys(filter).length > 0;
  return { filter, setFilter, isFiltered };
}
