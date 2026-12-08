import Dexie, { type Table } from 'dexie';
import type { Setlist, SongListItem } from '../types';
import type { CatalogSong, LibraryQuery, OfflineSnapshot, OfflineSong, OfflineState, RefreshTicket } from '../types/offline';
import { failedWrite, type LibraryChange } from './offlineChanges';
import { privateSetlistEntry } from './setlists';
import { splitTags } from './tagName';
import { STATUS, VISIBILITY } from './constants';
import { pageMeta, pageOffset } from '../../../shared/paging.mjs';
import { normalizeSearchText, pinyinKey } from '../../../shared/search.mjs';

type Database = Dexie & {
  songs: Table<OfflineSong, number>;
  catalog: Table<CatalogSong, number>;
  setlists: Table<Setlist, number>;
  state: Table<OfflineState, string>;
};
const unavailable = () => new Error('This item is not available in your downloaded library. Connect and refresh your download.');
const freshState = (accountId: number): OfflineState => ({
  id: 'current', accountId, enabled: true, epoch: crypto.randomUUID(), requestSerial: 0,
  revision: null, contractVersion: null, downloadedAt: null, checkedAt: null, songCount: 0, setlistCount: 0,
});
const matches = (state: OfflineState | undefined, ticket: RefreshTicket) => state?.enabled &&
  state.accountId === ticket.accountId && state.epoch === ticket.epoch && state.requestSerial === ticket.requestSerial;

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function identifiedRows(rows: unknown): rows is Record<string, unknown>[] {
  return Array.isArray(rows) && rows.every(row => record(row) && Number.isSafeInteger(row.id) && Number(row.id) > 0) &&
    new Set(rows.map(row => row.id)).size === rows.length;
}
function validateSnapshot(value: unknown, accountId: number): asserts value is OfflineSnapshot {
  if (!record(value) || value.schemaVersion !== 1 || value.accountId !== accountId ||
      !identifiedRows(value.songs) || !identifiedRows(value.catalog) || !identifiedRows(value.setlists)) {
    throw new Error('Invalid offline library download');
  }
  const ids = new Set(value.songs.map(s => s.id));
  const songs = new Map(value.songs.map(s => [s.id, s]));
  if (value.catalog.length !== ids.size || value.songs.some(s => typeof s.content !== 'string' ||
      typeof s.title !== 'string' || typeof s.updated_at !== 'string' || typeof s.created_at !== 'string' || !Number.isSafeInteger(s.familyId) || s.status !== STATUS.ACTIVE ||
      (s.visibility !== VISIBILITY.PUBLIC && s.user_id !== accountId)) ||
      value.catalog.some(s => !ids.has(s.id) || ['familyId', 'user_id', 'title', 'artist', 'visibility', 'status', 'language', 'updated_at', 'created_at'].some(key => s[key] !== songs.get(s.id)?.[key]) || !record(s.search) || typeof s.search.pinyin !== 'string' ||
        !['title', 'artist', 'lyrics'].every(key => Array.isArray((s.search as Record<string, unknown>)[key]) &&
          ((s.search as Record<string, unknown>)[key] as unknown[]).every(v => typeof v === 'string'))) ||
      value.setlists.some(s => s.user_id !== accountId || typeof s.name !== 'string' || !Array.isArray(s.entries) ||
        s.entries.some(e => !record(e) || typeof e.content !== 'string' || typeof e.title !== 'string' ||
          !Number.isSafeInteger(e.song_id) || (e.is_private_placeholder && (e.content !== '' || e.content_override !== null))))) {
    throw new Error('Incomplete offline library download');
  }
}

function collectVisibleEntries(setlists: Setlist[], ids: Set<number>) {
  for (const setlist of setlists) {
    for (const entry of setlist.entries) {
      if (!entry.is_private_placeholder) ids.add(entry.song_id);
    }
  }
  return ids;
}

async function snapshotRemovals(db: Database, current: OfflineState, snapshot: OfflineSnapshot) {
  const oldSetlists = await db.setlists.toArray();
  const oldSongs = new Set([...(current.removedSongs ?? []), ...await db.songs.toCollection().primaryKeys()]);
  collectVisibleEntries(oldSetlists, oldSongs);
  const nextSongs = collectVisibleEntries(snapshot.setlists, new Set(snapshot.songs.map(song => song.id)));
  const oldSets = new Set([...(current.removedSetlists ?? []), ...oldSetlists.map(sl => Number(sl.id))]);
  const nextSets = new Set(snapshot.setlists.map(sl => Number(sl.id)));
  return {
    removedSongs: [...oldSongs].filter(id => !nextSongs.has(id)),
    removedSetlists: [...oldSets].filter(id => !nextSets.has(id)),
  };
}

async function changeSongs(db: Database, current: OfflineState, mutation: Exclude<LibraryChange, { kind: 'setlist' }>,
  pending: Set<string>, removed: Set<number>) {
  pending.add('songs');
  if (mutation.kind === 'songs') return;
  const ids = mutation.kind === 'user' ? await db.catalog.where('user_id').equals(mutation.id).primaryKeys() : [mutation.id];
  const removing = mutation.kind === 'user' || mutation.remove === true;
  const affected = new Set(ids);
  for (const song of await db.songs.bulkGet(ids)) {
    if (song) pending.add(`family/${song.familyId}`);
  }
  if (mutation.kind === 'song' && mutation.parentId) {
    const parent = await db.songs.get(mutation.parentId);
    pending.add(`family/${parent?.familyId ?? mutation.parentId}`);
  }
  for (const id of ids) pending.add(`song/${id}`);
  if (removing) {
    current.songCount -= await db.songs.where('id').anyOf(ids).delete();
    await db.catalog.bulkDelete(ids);
    for (const id of ids) removed.add(id);
    current.fullRefresh = true;
  }
  const matchesEntry = (entry: Setlist['entries'][number]) => affected.has(entry.song_id) ||
    (mutation.kind === 'user' && !!mutation.username && entry.username === mutation.username);
  for (const sl of await db.setlists.toArray()) {
    if (!sl.entries.some(matchesEntry)) continue;
    if (removing) {
      sl.entries = sl.entries.map(entry => {
        if (!matchesEntry(entry)) return entry;
        removed.add(entry.song_id);
        return privateSetlistEntry(entry);
      });
      await db.setlists.put(sl);
    } else pending.add(`setlist/${sl.id}`);
  }
}

/** One page of rows with the server's paging fields. */
function page<T>(rows: T[], query: LibraryQuery) {
  const meta = pageMeta(rows.length, query.page || 1, query.limit || 20);
  const start = pageOffset(meta.page, meta.limit);
  return { meta, rows: rows.slice(start, start + meta.limit) };
}

export function createOfflineLibrary(name = 'chordvault-offline') {
  const db = new Dexie(name) as Database;
  db.version(1).stores({ songs: 'id,familyId', catalog: 'id,familyId,user_id,language', setlists: 'id', state: 'id' });
  const tables = [db.songs, db.catalog, db.setlists, db.state];
  const state = () => db.state.get('current');
  const clearRows = async () => { await db.songs.clear(); await db.catalog.clear(); await db.setlists.clear(); };
  async function enable(accountId: number) {
    await db.transaction('rw', tables, async () => {
      const current = await state();
      if (current?.enabled && current.accountId === accountId) return;
      await clearRows();
      await db.state.put(freshState(accountId));
    });
  }
  async function invalidate(accountId: number, disable = false, ticket?: RefreshTicket, currentSession = () => true) {
    return db.transaction('rw', tables, async () => {
      const current = await state();
      if (!currentSession() || current?.accountId !== accountId || (ticket && !matches(current, ticket))) return false;
      await clearRows();
      await db.state.put({ ...freshState(accountId), enabled: !disable && current.enabled });
      return true;
    });
  }
  async function acknowledgeAccess(accountId: number, item: Extract<LibraryChange, { kind: 'song' | 'setlist' }>,
    before: OfflineState, currentSession: () => boolean) {
    const { kind, id } = item;
    const key = `${kind}/${id}`;
    const wasDenied = kind === 'song' ? before.removedSongs?.includes(id) : item.publicDenied && before.publicSetlistDenials?.[id]?.denied;
    if (!wasDenied) return;
    await db.transaction('rw', db.state, async () => {
      const current = await state();
      if (!currentSession() || current?.accountId !== accountId || current.epoch !== before.epoch ||
          current.revision !== before.revision || current.itemChanges?.[key] !== before.itemChanges?.[key]) return;
      const revision = (current.localRevision ?? 0) + 1;
      if (kind === 'song') {
        if (!current.removedSongs?.includes(id)) return;
        current.removedSongs = current.removedSongs.filter(removed => removed !== id);
      } else {
        const denial = current.publicSetlistDenials?.[id];
        if (!denial?.denied || denial.revision !== before.publicSetlistDenials?.[id]?.revision) return;
        current.publicSetlistDenials = { ...current.publicSetlistDenials, [id]: { ...denial, denied: false } };
      }
      await db.state.put({ ...current, localRevision: revision, itemChanges: { ...current.itemChanges, [key]: revision } });
    });
  }
  /** Record changes and invalidate in-flight snapshots atomically across all tabs. */
  async function change(accountId: number, mutation: LibraryChange, expected?: Pick<OfflineState, 'epoch' | 'localRevision' | 'revision'>) {
    return db.transaction('rw', tables, async () => {
      const current = await state();
      if (!current?.enabled || current.accountId !== accountId || (expected && (expected.epoch !== current.epoch ||
          expected.revision !== current.revision))) return false;
      if (expected && mutation.kind === 'setlist') {
        if (mutation.publicDenied) {
          if (current.publicSetlistDenials?.[mutation.id]?.denied) return false;
        } else if (current.removedSetlists?.includes(mutation.id) || !await db.setlists.get(mutation.id)) return false;
      }
      if (expected && (mutation.kind === 'song' || mutation.kind === 'setlist') &&
          (current.itemChanges?.[`${mutation.kind}/${mutation.id}`] ?? 0) > (expected.localRevision ?? 0)) return false;
      if (expected && mutation.kind === 'song' && current.removedSongs?.includes(mutation.id)) return false;
      const pending = new Set(current.pending);
      const removedSongs = new Set(current.removedSongs);
      const removedSetlists = new Set(current.removedSetlists);
      if (mutation.kind === 'setlist') {
        pending.add('setlists');
        pending.add(`setlist/${mutation.id}`);
        if (mutation.remove) {
          current.setlistCount -= await db.setlists.where('id').equals(mutation.id).delete();
          removedSetlists.add(mutation.id);
          current.fullRefresh = true;
        }
      } else await changeSongs(db, current, mutation, pending, removedSongs);
      const localRevision = (current.localRevision ?? 0) + 1;
      if (mutation.kind === 'setlist' && mutation.publicDenied) {
        current.publicSetlistDenials = { ...current.publicSetlistDenials, [mutation.id]: { revision: localRevision, denied: true } };
      }
      const itemChanges = { ...current.itemChanges };
      if (mutation.kind === 'song' || mutation.kind === 'setlist') itemChanges[`${mutation.kind}/${mutation.id}`] = localRevision;
      await db.state.put({ ...current, pending: [...pending],
        removedSongs: [...removedSongs], removedSetlists: [...removedSetlists],
        localRevision, itemChanges, requestSerial: current.requestSerial + 1,
        checkedAt: null });
      return true;
    });
  }
  async function beginRefresh(accountId: number): Promise<RefreshTicket | null> {
    return db.transaction('rw', db.state, async () => {
      const current = await state();
      if (!current?.enabled || current.accountId !== accountId) return null;
      const requestSerial = current.requestSerial + 1;
      await db.state.put({ ...current, requestSerial });
      return { accountId, epoch: current.epoch, requestSerial };
    });
  }
  async function replaceDownload(ticket: RefreshTicket, snapshot: unknown, revision: string) {
    validateSnapshot(snapshot, ticket.accountId);
    if (!revision) throw new Error('Missing offline library revision');
    return db.transaction('rw', tables, async () => {
      const current = await state();
      if (!current || !matches(current, ticket)) return false;
      const removals = await snapshotRemovals(db, current, snapshot);
      await clearRows();
      await db.songs.bulkPut(snapshot.songs);
      await db.catalog.bulkPut(snapshot.catalog);
      await db.setlists.bulkPut(snapshot.setlists);
      const now = Date.now();
      await db.state.put({ ...current, revision, contractVersion: 1, downloadedAt: now, checkedAt: now,
        pending: [], fullRefresh: false, itemChanges: {}, ...removals,
        songCount: snapshot.songs.length, setlistCount: snapshot.setlists.length });
      return true;
    });
  }
  async function markChecked(ticket: RefreshTicket, revision: string) {
    return db.transaction('rw', tables, async () => {
      const current = await state();
      if (!current || !matches(current, ticket) || current.fullRefresh || current.revision !== revision || !await complete(current)) return false;
      await db.state.put({ ...current, pending: [], checkedAt: Date.now() });
      return true;
    });
  }
  async function complete(current: OfflineState) {
    return current.contractVersion === 1 && await db.songs.count() === current.songCount &&
      await db.catalog.count() === current.songCount && await db.setlists.count() === current.setlistCount;
  }
  async function status() {
    return db.transaction('r', tables, async () => {
      const current = await state();
      return current?.revision && !await complete(current) ? { ...current, revision: null, downloadedAt: null } : current;
    });
  }
  async function read<T>(accountId: number, key: string | null, callback: (current: OfflineState) => Promise<T>): Promise<T> {
    return db.transaction('r', tables, async () => {
      const current = await state();
      if (!current?.enabled || current.accountId !== accountId || !current.revision || !await complete(current)) throw unavailable();
      if (failedWrite(accountId)) throw unavailable();
      if (key && current.pending?.includes(key)) throw new Error('Could not load your latest changes. Connect and refresh your library.');
      return callback(current);
    });
  }
  async function need<T>(table: Table<T, number>, id: number) {
    const row = await table.get(id);
    if (!row) throw unavailable();
    return row;
  }
  const getSong = (accountId: number, id: number) => read(accountId, `song/${id}`, () => need(db.songs, id));
  const getVersions = (accountId: number, id: number) => read(accountId, null, async current => {
    const song = await need(db.songs, id);
    if (current.pending?.includes(`family/${song.familyId}`)) throw unavailable();
    return db.songs.where('familyId').equals(song.familyId).sortBy('created_at');
  });
  const getSetlist = (accountId: number, id: number) => read(accountId, `setlist/${id}`, () => need(db.setlists, id));
  const querySongs = (accountId: number, query: LibraryQuery, allowStale = false) => read(accountId, allowStale ? null : 'songs', async () => {
    const terms = (query.q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    const pinyin = pinyinKey(query.q || '');
    const tags = query.tags ?? [];
    const groups = new Map<number, { row: CatalogSong; score: number; familyUpdated: string }>();
    const counts = new Map<number, number>();
    await db.catalog.each(row => {
      counts.set(row.familyId, (counts.get(row.familyId) || 0) + 1);
      if (query.own ? row.user_id !== accountId : row.visibility !== VISIBILITY.PUBLIC) return;
      if (query.language && row.language !== query.language) return;
      if (tags.length && !splitTags(row.tags).some(tag => tags.includes(tag))) return;
      const fieldMatch = (forms: string[]) => terms.every(term => forms.some(form => form.includes(term)));
      const { title, artist, lyrics } = row.search;
      if (terms.length && !fieldMatch([...title, ...artist, ...lyrics]) && !row.search.pinyin.includes(pinyin)) return;
      // Same ranking as the server: title > artist > pinyin > lyrics only.
      const score = terms.length ? (fieldMatch(title) ? 3 : fieldMatch(artist) ? 2 : row.search.pinyin.includes(pinyin) ? 1 : 0) : 0;
      const previous = groups.get(row.familyId);
      const familyUpdated = previous && previous.familyUpdated > row.updated_at ? previous.familyUpdated : row.updated_at;
      if (!previous || score > previous.score || (score === previous.score &&
        (row.updated_at > previous.row.updated_at || (row.updated_at === previous.row.updated_at && row.id > previous.row.id)))) {
        groups.set(row.familyId, { row, score, familyUpdated });
      } else previous.familyUpdated = familyUpdated;
    });
    const results = [...groups.values()].sort((a, b) => b.score - a.score || b.familyUpdated.localeCompare(a.familyUpdated) || b.row.id - a.row.id);
    const { meta, rows } = page(results, query);
    const songs: SongListItem[] = rows.map(({ row }) => {
      const { search: _, familyId, ...metadata } = row;
      return { ...metadata, version_count: counts.get(familyId) || 1, key: row.key ?? null };
    });
    return { ...meta, songs };
  });
  const querySetlists = (accountId: number, query: LibraryQuery, allowStale = false) => read(accountId, allowStale ? null : 'setlists', async () => {
    const q = normalizeSearchText(query.q || '');
    const day = (s: Setlist) => s.event_date || (s.created_at || '').slice(0, 10);
    const rows = (await db.setlists.toArray()).filter(s => (!q || (s.search ?? [s.name.toLowerCase()]).some(form => form.includes(q))) &&
      (!query.dateFrom || day(s) >= query.dateFrom) && (!query.dateTo || (!!day(s) && day(s) <= query.dateTo)))
      .sort((a, b) => (b.event_date || '').localeCompare(a.event_date || '') || (b.updated_at || '').localeCompare(a.updated_at || '') || Number(a.id) - Number(b.id));
    const { meta, rows: shown } = page(rows, query);
    return { ...meta, setlists: shown.map(({ entries, search: _, ...s }) => ({ ...s, song_count: entries.length })) };
  });
  return { db, state, status, enable, change, acknowledgeAccess, invalidate, disable: (accountId: number, ticket?: RefreshTicket, currentSession?: () => boolean) => invalidate(accountId, true, ticket, currentSession), beginRefresh,
    replaceDownload, markChecked, getSong, getVersions, getSetlist, querySongs, querySetlists };
}

export const offlineLibrary = createOfflineLibrary();
