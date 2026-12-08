import type { Song, Setlist } from './index';

export interface OfflineSong extends Song { familyId: number }
export interface CatalogSong extends Omit<OfflineSong, 'content'> {
  search: { title: string[]; artist: string[]; lyrics: string[]; pinyin: string };
}
export interface OfflineSnapshot {
  schemaVersion: 1;
  accountId: number;
  songs: OfflineSong[];
  catalog: CatalogSong[];
  setlists: Setlist[];
}
export interface RefreshTicket { accountId: number; epoch: string; requestSerial: number }
export interface OfflineState {
  id: 'current';
  accountId: number;
  enabled: boolean;
  epoch: string;
  requestSerial: number;
  localRevision?: number;
  pending?: string[];
  itemChanges?: Record<string, number>;
  fullRefresh?: boolean;
  removedSongs?: number[];
  removedSetlists?: number[];
  publicSetlistDenials?: Record<string, { revision: number; denied: boolean }>;
  revision: string | null;
  contractVersion: number | null;
  downloadedAt: number | null;
  checkedAt: number | null;
  songCount: number;
  setlistCount: number;
}
export interface LibraryQuery {
  q?: string;
  language?: string;
  tags?: string[];
  page?: number;
  limit?: number;
  own?: boolean;
  dateFrom?: string;
  dateTo?: string;
}
export type LibraryPage<T, K extends string> = { total: number; page: number; limit: number; totalPages: number } & Record<K, T[]>;
