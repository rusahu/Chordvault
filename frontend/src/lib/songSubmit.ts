import { detectFormat, toChordPro, ensureKeyDirective } from './chords';
import { extractDirective, parseBpm, readSongMetadata, SONG_FIELDS } from '../../../shared/chordpro.mjs';
import { SONG_ERRORS } from '../../../shared/song-errors.mjs';
import { MAX_CONTENT_LENGTH, MIN_BPM, MAX_BPM } from './constants';
import type { ApiCaller } from './api';

type PreparedSong = { content: string; format: string } | { error: string };

/** The editor's save checks and conversion, shared by every "save a song" path. */
export function prepareSongForSave(raw: string, { requireLanguage = true } = {}): PreparedSong {
  const text = raw.trim();
  if (text.length > MAX_CONTENT_LENGTH) {
    return { error: extractDirective(text, SONG_FIELDS.title.directive) ? SONG_ERRORS.contentTooLarge : SONG_ERRORS.titleRequired };
  }
  const { title, bpm: tempo, language } = readSongMetadata(text);
  if (!title) return { error: SONG_ERRORS.titleRequired };
  if (tempo && parseBpm(tempo, MIN_BPM, MAX_BPM) === null) return { error: SONG_ERRORS.bpmRange };
  const format = detectFormat(text);
  if (!format) return { error: SONG_ERRORS.noChords };
  if (requireLanguage && !language) return { error: SONG_ERRORS.languageRequired };
  return { content: ensureKeyDirective(toChordPro(text)), format };
}

/** The prepared song, or throws its save-check message so the caller's error handling shows it. */
export function requirePreparedSong(raw: string, options?: { requireLanguage?: boolean }) {
  const prepared = prepareSongForSave(raw, options);
  if ('error' in prepared) throw new Error(prepared.error);
  return prepared;
}

export async function createSongVersion(call: ApiCaller, songId: number, raw: string, options?: { requireLanguage?: boolean }) {
  const { content } = requirePreparedSong(raw, options);
  const { id } = await call<{ id: number }>('POST', `/api/songs/${songId}/version`, { content });
  return { id, content };
}
