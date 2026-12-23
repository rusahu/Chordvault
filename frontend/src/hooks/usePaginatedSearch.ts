import { useCallbackRef } from '@mantine/hooks';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { errorMessage } from '../lib/errors';
import { useActiveRef } from './useActiveRef';
import type { LibraryPage, LibraryQuery } from '../types/offline';
import { searchPage, useSearchSessionValue } from './useSearchSessionValue';

export interface PaginatedSearchOptions<T, K extends string> {
  pageKey: string;
  listKey: K;
  filters: LibraryQuery;
  fetchPage: (query: LibraryQuery) => Promise<LibraryPage<T, K>>;
  persist: (filters: LibraryQuery) => void;
  setQuery?: (query: string) => void;
  enabled?: boolean;
  /** A new value retries the last requested search and page (e.g. the downloaded library changed). */
  reloadKey?: unknown;
}

/** List state shared by the search views. A new `fetchPage` reloads with the latest filters; typing never does. */
export function usePaginatedSearch<T, K extends string>({ pageKey, listKey, filters, fetchPage, persist, setQuery, enabled = true, reloadKey }: PaginatedSearchOptions<T, K>) {
  const [savedPage, savePage] = useSearchSessionValue(pageKey, '1');
  const [items, setItems] = useState<T[]>([]);
  const [page, setPage] = useState(() => searchPage(savedPage));
  const [totalPages, setTotalPages] = useState(1);
  const [appliedFilters, setAppliedFilters] = useState<LibraryQuery | null>(null);
  const [loadSucceeded, setLoadSucceeded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const active = useActiveRef();
  const latestRequest = useRef(0);
  const persistFilters = useCallbackRef(persist);
  // The newest search asked for, so a reload repeats it even while in flight or after it failed.
  const lastRequest = useRef<{ query: LibraryQuery; page: number } | null>(null);

  const load = useCallback(async (next: LibraryQuery, targetPage = 1) => {
    const request = ++latestRequest.current;
    const isCurrent = () => active.current && request === latestRequest.current;
    lastRequest.current = { query: next, page: targetPage };
    setLoadSucceeded(false);
    setLoadError('');
    try {
      let data = await fetchPage({ ...next, page: targetPage });
      // The list shrank under this page (paging does not clamp): show the last real page instead.
      if (isCurrent() && data.page > Math.max(1, data.totalPages)) data = await fetchPage({ ...next, page: Math.max(1, data.totalPages) });
      if (!isCurrent()) return;
      const lists: Record<K, T[]> = data;
      setItems(lists[listKey]);
      setPage(data.page);
      setTotalPages(data.totalPages);
      setAppliedFilters(next);
      lastRequest.current = { query: next, page: data.page };
      persistFilters(next);
      savePage(String(data.page));
      setLoadSucceeded(true);
    } catch (e) {
      if (isCurrent()) { setLoadError(errorMessage(e)); setItems([]); }
    }
  }, [active, fetchPage, listKey, savePage, persistFilters]);

  const loadCurrent = useEffectEvent((run: typeof load, on: boolean) => {
    if (on) void run(filters, page);
  });
  useEffect(() => { loadCurrent(load, enabled); }, [load, enabled]);

  const reloadLast = useEffectEvent((run: typeof load) => {
    if (enabled && lastRequest.current) void run(lastRequest.current.query, lastRequest.current.page);
  });
  const shownKey = useRef(reloadKey);
  useEffect(() => {
    if (Object.is(shownKey.current, reloadKey)) return;
    shownKey.current = reloadKey;
    reloadLast(load);
  }, [reloadKey, load]);

  // A disabled search (e.g. the local setlists tab) only remembers the filters.
  const apply = (next: LibraryQuery) => {
    if (enabled) void load(next);
    else persistFilters(next);
  };
  const search = () => apply(filters);
  const refine = (patch: LibraryQuery) => apply({ ...filters, ...patch });
  const clear = () => { setQuery?.(''); refine({ q: '' }); };
  const goToPage = (target: number) => {
    if (!enabled) return;
    void load(filters, target);
    window.scrollTo(0, 0);
  };

  const loaded = !enabled || appliedFilters !== null;
  const empty = loadSucceeded && items.length === 0;
  return { items, page, totalPages, appliedFilters, loaded, empty, loadError, search, refine, clear, goToPage };
}
