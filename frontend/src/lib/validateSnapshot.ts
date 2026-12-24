import { t } from './i18n';
import type { OfflineSnapshot } from '../types/offline';
import { STATUS, VISIBILITY } from './constants';

type Row = Record<string, unknown>;
const catalogFields = ['familyId', 'user_id', 'title', 'artist', 'visibility', 'status', 'language', 'updated_at', 'created_at'];

function record(value: unknown): value is Row {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function identifiedRows(rows: unknown): rows is Row[] {
  return Array.isArray(rows) && rows.every(row => record(row) && Number.isSafeInteger(row.id) && Number(row.id) > 0) &&
    new Set(rows.map(row => row.id)).size === rows.length;
}

function validSong(song: Row, accountId: number) {
  return typeof song.content === 'string' && typeof song.title === 'string' &&
    typeof song.updated_at === 'string' && typeof song.created_at === 'string' &&
    Number.isSafeInteger(song.familyId) && song.status === STATUS.ACTIVE &&
    (song.visibility === VISIBILITY.PUBLIC || song.user_id === accountId);
}

function validCatalogRow(row: Row, song: Row | undefined) {
  const { search } = row;
  if (!song || !catalogFields.every(key => row[key] === song[key])) return false;
  if (!record(search) || typeof search.pinyin !== 'string') return false;
  return [search.title, search.artist, search.lyrics].every(terms =>
    Array.isArray(terms) && terms.every(term => typeof term === 'string'));
}

function validEntry(entry: unknown) {
  if (!record(entry) || !Number.isSafeInteger(entry.song_id)) return false;
  if (typeof entry.content !== 'string' || typeof entry.title !== 'string') return false;
  return !entry.is_private_placeholder || (entry.content === '' && entry.content_override === null);
}

function validSetlist(setlist: Row, accountId: number) {
  return setlist.user_id === accountId && typeof setlist.name === 'string' &&
    Array.isArray(setlist.entries) && setlist.entries.every(validEntry);
}

export function validateSnapshot(value: unknown, accountId: number): asserts value is OfflineSnapshot {
  if (!record(value) || value.schemaVersion !== 1 || value.accountId !== accountId ||
      !identifiedRows(value.songs) || !identifiedRows(value.catalog) || !identifiedRows(value.setlists)) {
    throw new Error(t('offline.invalidDownload'));
  }

  const songs = new Map(value.songs.map(song => [song.id, song]));
  if (value.catalog.length !== songs.size || !value.songs.every(song => validSong(song, accountId)) ||
      !value.catalog.every(row => validCatalogRow(row, songs.get(row.id))) ||
      !value.setlists.every(list => validSetlist(list, accountId))) {
    throw new Error(t('offline.incompleteDownload'));
  }
}
