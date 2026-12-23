import { act, renderHook, waitFor } from '@testing-library/react';
import { usePaginatedSearch, type PaginatedSearchOptions } from '../usePaginatedSearch';
import type { LibraryPage } from '../../types/offline';

type Options = PaginatedSearchOptions<string, 'songs'>;
const pageKey = 'cv_test_page';
const result = (songs: string[], page = 1, totalPages = 1): LibraryPage<string, 'songs'> =>
  ({ songs, page, totalPages, total: songs.length, limit: 20 });
const options = (overrides: Partial<Options> = {}): Options =>
  ({ pageKey, listKey: 'songs', filters: { q: 'grace' }, fetchPage: vi.fn(async () => result(['a'])), persist: vi.fn(), ...overrides });

beforeEach(() => sessionStorage.clear());

it('restores the stored page, loads the current filters and saves the server page', async () => {
  sessionStorage.setItem(pageKey, '3');
  const opts = options({ fetchPage: vi.fn(async () => result(['a'], 2, 5)) });
  const hook = renderHook(() => usePaginatedSearch(opts));
  expect(hook.result.current.appliedFilters).toBeNull();
  await waitFor(() => expect(hook.result.current.loaded).toBe(true));
  expect(opts.fetchPage).toHaveBeenCalledWith({ q: 'grace', page: 3 });
  expect(hook.result.current).toMatchObject({ items: ['a'], page: 2, totalPages: 5, loadError: '' });
  expect(opts.persist).toHaveBeenCalledWith({ q: 'grace' });
  expect(sessionStorage.getItem(pageKey)).toBe('2');
});

it('reports a failed load, clears the list and keeps the saved filters', async () => {
  const fetchPage = vi.fn<Options['fetchPage']>().mockResolvedValueOnce(result(['a'])).mockRejectedValueOnce(new Error('Search failed'));
  const opts = options({ fetchPage });
  const hook = renderHook(() => usePaginatedSearch(opts));
  await waitFor(() => expect(hook.result.current.items).toEqual(['a']));
  act(() => hook.result.current.refine({ q: 'other' }));
  await waitFor(() => expect(hook.result.current.loadError).toBe('Search failed'));
  expect(hook.result.current.items).toEqual([]);
  expect(hook.result.current.appliedFilters).toEqual({ q: 'grace' });
  expect(opts.persist).toHaveBeenCalledOnce();
});

it('marks a disabled search loaded without fetching', async () => {
  const opts = options({ enabled: false });
  const hook = renderHook(() => usePaginatedSearch(opts));
  await waitFor(() => expect(hook.result.current.loaded).toBe(true));
  expect(opts.fetchPage).not.toHaveBeenCalled();
});

it('does not reload while filters change, but reloads with the latest filters when the reader changes', async () => {
  const first = vi.fn(async () => result(['a']));
  const second = vi.fn(async () => result(['b']));
  const persist = vi.fn();
  const hook = renderHook(
    ({ fetchPage, q }: { fetchPage: Options['fetchPage']; q: string }) =>
      usePaginatedSearch({ pageKey, listKey: 'songs', filters: { q }, fetchPage, persist: f => persist(f) }),
    { initialProps: { fetchPage: first, q: 'one' } },
  );
  await waitFor(() => expect(hook.result.current.items).toEqual(['a']));
  hook.rerender({ fetchPage: first, q: 'two' });
  hook.rerender({ fetchPage: first, q: 'three' });
  expect(first).toHaveBeenCalledOnce();
  hook.rerender({ fetchPage: second, q: 'three' });
  await waitFor(() => expect(hook.result.current.items).toEqual(['b']));
  expect(second).toHaveBeenCalledExactlyOnceWith({ q: 'three', page: 1 });
});

it('ignores a response that arrives after unmount', async () => {
  sessionStorage.setItem(pageKey, '1');
  let resolve!: (value: LibraryPage<string, 'songs'>) => void;
  const opts = options({ fetchPage: vi.fn(() => new Promise<LibraryPage<string, 'songs'>>(r => { resolve = r; })) });
  const hook = renderHook(() => usePaginatedSearch(opts));
  await waitFor(() => expect(opts.fetchPage).toHaveBeenCalled());
  hook.unmount();
  await act(async () => resolve(result(['late'], 4)));
  expect(opts.persist).not.toHaveBeenCalled();
  expect(sessionStorage.getItem(pageKey)).toBe('1');
});

it('keeps the latest request when an earlier one finishes last', async () => {
  let resolveSlow!: (page: LibraryPage<string, 'songs'>) => void;
  const fetchPage = vi.fn<Options['fetchPage']>()
    .mockResolvedValueOnce(result(['initial']))
    .mockImplementationOnce(() => new Promise(resolve => { resolveSlow = resolve; }))
    .mockResolvedValueOnce(result(['kids or christmas']));
  const opts = options({ fetchPage });
  const hook = renderHook(() => usePaginatedSearch(opts));
  await waitFor(() => expect(hook.result.current.items).toEqual(['initial']));
  act(() => hook.result.current.refine({ tags: ['kids'] }));
  expect(hook.result.current.appliedFilters).toEqual({ q: 'grace' });
  act(() => hook.result.current.refine({ tags: ['kids', 'christmas'] }));
  await waitFor(() => expect(hook.result.current.items).toEqual(['kids or christmas']));
  await act(async () => { resolveSlow(result(['kids only'])); });
  expect(hook.result.current.items).toEqual(['kids or christmas']);
  expect(hook.result.current.appliedFilters).toEqual({ q: 'grace', tags: ['kids', 'christmas'] });
  expect(opts.persist).toHaveBeenLastCalledWith({ q: 'grace', tags: ['kids', 'christmas'] });
});

it('searches, refines, pages and clears with the current filters', async () => {
  const setQuery = vi.fn();
  const opts = options({ filters: { q: 'grace', language: 'en' }, setQuery });
  const hook = renderHook(() => usePaginatedSearch(opts));
  await waitFor(() => expect(hook.result.current.loaded).toBe(true));
  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  await act(async () => { hook.result.current.search(); });
  expect(opts.fetchPage).toHaveBeenLastCalledWith({ q: 'grace', language: 'en', page: 1 });
  await act(async () => { hook.result.current.refine({ language: 'zh' }); });
  expect(opts.fetchPage).toHaveBeenLastCalledWith({ q: 'grace', language: 'zh', page: 1 });
  await act(async () => { hook.result.current.goToPage(4); });
  expect(opts.fetchPage).toHaveBeenLastCalledWith({ q: 'grace', language: 'en', page: 4 });
  expect(scroll).toHaveBeenCalledWith(0, 0);
  await act(async () => { hook.result.current.clear(); });
  expect(setQuery).toHaveBeenCalledWith('');
  expect(opts.fetchPage).toHaveBeenLastCalledWith({ q: '', language: 'en', page: 1 });
});

it('a disabled search only saves cleared or refined filters', async () => {
  const opts = options({ enabled: false, filters: { q: 'grace', dateFrom: '2026-01-01' }, setQuery: vi.fn() });
  const hook = renderHook(() => usePaginatedSearch(opts));
  await waitFor(() => expect(hook.result.current.loaded).toBe(true));
  act(() => { hook.result.current.clear(); hook.result.current.refine({ dateTo: '2026-02-01' }); hook.result.current.goToPage(2); hook.result.current.search(); });
  expect(opts.fetchPage).not.toHaveBeenCalled();
  expect(opts.persist).toHaveBeenCalledWith({ q: '', dateFrom: '2026-01-01' });
  expect(opts.persist).toHaveBeenCalledWith({ q: 'grace', dateFrom: '2026-01-01', dateTo: '2026-02-01' });
});

it('reloads the last search, not the draft, when reloadKey changes', async () => {
  const fetchPage = vi.fn(async () => result(['a'], 2, 3));
  let props = options({ fetchPage, filters: { q: 'a' } });
  sessionStorage.setItem(pageKey, '2');
  const hook = renderHook((p: Options) => usePaginatedSearch(p), { initialProps: props });
  await waitFor(() => expect(hook.result.current.loaded).toBe(true));
  props = { ...props, filters: { q: 'ab' } };
  hook.rerender(props);
  fetchPage.mockResolvedValueOnce(result(['b'], 2, 3));
  hook.rerender({ ...props, reloadKey: 'r2' });
  await waitFor(() => expect(hook.result.current.items).toEqual(['b']));
  expect(fetchPage).toHaveBeenCalledTimes(2);
  expect(fetchPage).toHaveBeenLastCalledWith({ q: 'a', page: 2 });
  expect(hook.result.current.appliedFilters).toEqual({ q: 'a' });
});

it('steps back when the page no longer exists after a reload', async () => {
  const fetchPage = vi.fn(async () => result(['a'], 2, 2));
  sessionStorage.setItem(pageKey, '2');
  const props = options({ fetchPage, reloadKey: 'r1' });
  const hook = renderHook((p: Options) => usePaginatedSearch(p), { initialProps: props });
  await waitFor(() => expect(hook.result.current.page).toBe(2));
  fetchPage.mockResolvedValueOnce(result([], 2, 1)).mockResolvedValueOnce(result(['z'], 1, 1));
  hook.rerender({ ...props, reloadKey: 'r2' });
  await waitFor(() => expect(hook.result.current).toMatchObject({ items: ['z'], page: 1, totalPages: 1 }));
  expect(fetchPage).toHaveBeenLastCalledWith({ q: 'grace', page: 1 });
  expect(sessionStorage.getItem(pageKey)).toBe('1');
});

it('reloads the search still in flight, not the last finished one', async () => {
  let finishB!: (value: ReturnType<typeof result>) => void;
  const fetchPage = vi.fn(async () => result(['a']));
  const props = options({ fetchPage, filters: { q: 'a' }, reloadKey: 'r1' });
  const hook = renderHook((p: Options) => usePaginatedSearch(p), { initialProps: props });
  await waitFor(() => expect(hook.result.current.items).toEqual(['a']));
  fetchPage.mockImplementationOnce(() => new Promise(resolve => { finishB = resolve; }));
  act(() => hook.result.current.refine({ q: 'b' }));
  fetchPage.mockResolvedValueOnce(result(['b2']));
  hook.rerender({ ...props, reloadKey: 'r2' });
  await waitFor(() => expect(hook.result.current.items).toEqual(['b2']));
  expect(fetchPage).toHaveBeenLastCalledWith({ q: 'b', page: 1 });
  await act(async () => finishB(result(['b'])));
});

it('retries a failed first load when the download changes', async () => {
  const fetchPage = vi.fn<Options['fetchPage']>().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(result(['a']));
  const props = options({ fetchPage, reloadKey: 'r1' });
  const hook = renderHook((p: Options) => usePaginatedSearch(p), { initialProps: props });
  await waitFor(() => expect(hook.result.current.loadError).toBe('offline'));
  hook.rerender({ ...props, reloadKey: 'r2' });
  await waitFor(() => expect(hook.result.current.items).toEqual(['a']));
});

it('retries a failed reset on download refresh without applying an unsent draft', async () => {
  const fetchPage = vi.fn<Options['fetchPage']>()
    .mockResolvedValueOnce(result([]))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(result(['restored']));
  const props = options({ fetchPage, reloadKey: 'r1' });
  const hook = renderHook((p: Options) => usePaginatedSearch(p), { initialProps: props });
  await waitFor(() => expect(hook.result.current.empty).toBe(true));
  const reset = { q: '', language: '', tags: [] };
  act(() => hook.result.current.refine(reset));
  await waitFor(() => expect(hook.result.current.loadError).toBe('offline'));
  expect(hook.result.current).toMatchObject({ empty: false, appliedFilters: props.filters });
  hook.rerender({ ...props, filters: { q: 'unfinished' }, reloadKey: 'r2' });
  await waitFor(() => expect(hook.result.current.items).toEqual(['restored']));
  expect(fetchPage).toHaveBeenLastCalledWith({ ...reset, page: 1 });
  expect(hook.result.current.appliedFilters).toEqual(reset);
  expect(props.persist).toHaveBeenLastCalledWith(reset);
});

it('persists an in-flight page with the latest callback without fetching again', async () => {
  let finish!: (page: ReturnType<typeof result>) => void;
  const fetchPage = vi.fn(() => new Promise<ReturnType<typeof result>>(resolve => { finish = resolve; }));
  const props = options({ fetchPage });
  const persist = vi.fn();
  const hook = renderHook((opts: Options) => usePaginatedSearch(opts), { initialProps: props });
  hook.rerender({ ...props, persist });
  await act(async () => finish(result(['Grace'])));
  expect(fetchPage).toHaveBeenCalledOnce();
  expect(props.persist).not.toHaveBeenCalled();
  expect(persist).toHaveBeenCalledWith({ q: 'grace' });
});
