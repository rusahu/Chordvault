import { tReplace } from './i18n';
import type { Setlist, SongVersion } from '../types';

/** SQLite CURRENT_TIMESTAMP is UTC without a zone; read it as UTC. */
export function parseDbTime(s: string): Date {
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s.replace(' ', 'T')}Z`);
}

export const formatDbDate = (s: string | null | undefined) => (s ? parseDbTime(s).toLocaleDateString() : '');

export const formatEventDate = (value: string): string => new Date(value).toLocaleDateString(undefined, { timeZone: 'UTC' });

export function formatSetlistDate({ event_date, updated_at }: Pick<Setlist, 'event_date' | 'updated_at'>, t: (key: string) => string) {
  if (event_date) return `${t('setlist.event')} ${formatEventDate(event_date)}`;
  return updated_at ? `${t('setlist.updated')} ${formatDbDate(updated_at)}` : '';
}

export const formatTimestamp = (ms: number) => new Date(ms).toLocaleString();

export const formatBpm = (bpm: number) => tReplace('display.bpm', { bpm });

export const formatSongCount = (count: number, t: (key: string) => string) =>
  `${count} ${count !== 1 ? t('admin.songPlural') : t('admin.song')}`;

export const versionLabel = (version: Pick<SongVersion, 'username' | 'display_name' | 'youtube_url'>, index: number) =>
  `${index + 1} (${version.display_name || '@' + version.username}) ${version.youtube_url ? '▶' : ''}`;
