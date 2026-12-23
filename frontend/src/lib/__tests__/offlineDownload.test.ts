import 'fake-indexeddb/auto';
import { createOfflineLibrary } from '../offlineLibrary';
import { downloadOfflineLibrary } from '../offlineDownload';
const user = { id: 1, username: 'demo', sessionId: 'token', role: 'user' };
let library: ReturnType<typeof createOfflineLibrary>;
beforeEach(async () => { library = createOfflineLibrary(crypto.randomUUID()); await library.enable(1); });
afterEach(async () => { await library.db.delete(); vi.unstubAllGlobals(); });

it('downloads with authorization and commits only a complete response', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ schemaVersion: 1, accountId: 1, songs: [], catalog: [], setlists: [] }), { headers: { ETag: 'A' } }));
  vi.stubGlobal('fetch', fetcher);
  await downloadOfflineLibrary(user, library, new AbortController().signal);
  expect(fetcher.mock.calls[0][1].headers['X-ChordVault-Session']).toBe('token');
  expect((await library.state())?.revision).toBe('A');
});

it('keeps the previous snapshot when the network fails', async () => {
  const ticket = (await library.beginRefresh(1))!;
  await library.replaceDownload(ticket, { schemaVersion: 1, accountId: 1, songs: [], catalog: [], setlists: [] }, 'A');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
  await expect(downloadOfflineLibrary(user, library, new AbortController().signal)).rejects.toThrow('offline');
  expect((await library.state())?.revision).toBe('A');
});

it('invalidates downloaded data after an authenticated rejection', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 403 })));
  await expect(downloadOfflineLibrary(user, library, new AbortController().signal)).rejects.toThrow();
  expect((await library.state())?.enabled).toBe(false);
});

it('ignores a late rejection from before the user re-enabled downloads', async () => {
  let respond!: (response: Response) => void;
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(resolve => { respond = resolve; })));
  const pending = downloadOfflineLibrary(user, library);
  await vi.waitFor(() => expect(respond).toBeTypeOf('function'));
  await library.disable(1);
  await library.enable(1);
  const epoch = (await library.state())!.epoch;
  respond(new Response('{}', { status: 403 }));
  await expect(pending).resolves.toBe(false);
  expect((await library.state())?.enabled).toBe(true);
  expect((await library.state())?.epoch).toBe(epoch);
});


it('preserves the disabled-account error code and clears the current download', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error: 'Account is disabled', code: 'ACCOUNT_DISABLED' }, { status: 403 })));
  await expect(downloadOfflineLibrary(user, library)).rejects.toMatchObject({ status: 403, code: 'ACCOUNT_DISABLED', message: 'Account is disabled' });
  expect((await library.state())?.enabled).toBe(false);
});

it('keeps the renewed session when another tab signs in while the rejection body is being read', async () => {
  const response = new Response(null, { status: 401 });
  let current = true;
  vi.spyOn(response, 'json').mockImplementation(async () => { current = false; return { error: 'Expired' }; });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
  await expect(downloadOfflineLibrary(user, library, undefined, () => current)).resolves.toBe(false);
  expect((await library.state())?.enabled).toBe(true);
});


it('checks the session inside the purge transaction when storage was busy', async () => {
  const response = Response.json({ error: 'Expired' }, { status: 401 });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
  let current = true;
  const disable = library.disable;
  vi.spyOn(library, 'disable').mockImplementation((...args) => {
    current = false;
    return disable(...args);
  });
  await expect(downloadOfflineLibrary(user, library, undefined, () => current)).resolves.toBe(false);
  expect((await library.state())?.enabled).toBe(true);
});

it('preserves a confirmed session rejection if the download purge fails', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error: 'Account is disabled', code: 'ACCOUNT_DISABLED' }, { status: 403 })));
  vi.spyOn(library, 'disable').mockRejectedValue(new Error('Storage unavailable'));
  await expect(downloadOfflineLibrary(user, library)).rejects.toMatchObject({ status: 403, code: 'ACCOUNT_DISABLED' });
});
