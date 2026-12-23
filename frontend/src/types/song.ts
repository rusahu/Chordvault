export interface Song {
  id: number;
  title: string;
  artist: string;
  content: string;
  visibility: string;
  youtube_url: string | null;
  bpm: number | null;
  tags: string | null;
  language: string;
  format_detected: string | null;
  display_name?: string;
  username: string;
  user_id: number;
  parent_id: number | null;
  status: string;
  created_at: string;
  updated_at: string;
  key?: string;
  version_count?: number;
}

export interface SongListItem {
  id: number;
  title: string;
  artist: string;
  key: string | null;
  bpm: number | null;
  tags: string | null;
  language: string;
  visibility: string;
  display_name?: string;
  username: string;
  youtube_url?: string | null;
  version_count?: number;
}

export interface Correction {
  needs_target: boolean;
  targets?: Pick<SongVersion, 'id' | 'title' | 'username' | 'display_name'>[];
  id: number;
  content: string;
  display_name?: string;
  username: string;
  created_at: string;
}

export interface SongVersion {
  id: number;
  title: string;
  display_name?: string;
  username: string;
  parent_id: number | null;
  youtube_url: string | null;
}
