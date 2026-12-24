import { useI18n } from '../context/I18nContext';
import { useState, useCallback } from 'react';
import { useDebouncedCallback, useSetState } from '@mantine/hooks';
import { SONG_FIELDS, readSongMetadata } from '../../../shared/chordpro.mjs';
import { updateDirective, detectFormat } from '../lib/chords';
import { splitTags } from '../lib/tagName';
import { SONG_ERRORS } from '../../../shared/song-errors.mjs';

type EditorFields = Record<Exclude<keyof typeof SONG_FIELDS, 'key' | 'tags'>, string> & { tags: string[] };

const emptyFields: EditorFields = { title: '', artist: '', bpm: '', youtubeUrl: '', tags: [], language: '' };

export function useSongEditor(initialContent: string = '') {
  const { t } = useI18n();
  const [content, setContent] = useState(initialContent);
  const [fields, setFields] = useSetState(emptyFields);
  const [formatBadge, setFormatBadge] = useState<{ text: string; ok: boolean } | null>(null);

  const updateBadge = useCallback((text: string) => {
    const fmt = detectFormat(text);
    if (fmt) setFormatBadge({ text: fmt === 'Chords over lyrics' ? t('songEdit.chordsOverLyrics') : fmt, ok: true });
    else if (text?.trim()) setFormatBadge({ text: SONG_ERRORS.noChords, ok: false });
    else setFormatBadge(null);
  }, [t]);

  const syncContentToFields = useCallback((text: string) => {
    const { title, artist, bpm, youtubeUrl, tags, language } = readSongMetadata(text);
    setFields({
      title: title ?? '', artist: artist ?? '', youtubeUrl: youtubeUrl ?? '',
      bpm: bpm && /^\d+$/.test(bpm) ? bpm : '', tags: splitTags(tags), language: language ?? '',
    });
  }, [setFields]);

  const scheduleSync = useDebouncedCallback(syncContentToFields, 150);

  const setInitialContent = useCallback((text: string) => {
    scheduleSync.cancel();
    setContent(text);
    updateBadge(text);
    syncContentToFields(text);
  }, [syncContentToFields, scheduleSync, updateBadge]);

  const handleContentChange = useCallback((text: string) => {
    setContent(text);
    updateBadge(text);
    scheduleSync(text);
  }, [scheduleSync, updateBadge]);

  const setField = useCallback(<K extends keyof EditorFields>(field: K, value: EditorFields[K]) => {
    scheduleSync.cancel();
    setFields({ [field]: value });
    const text = typeof value === 'string' ? value : value.join(',');
    setContent(prev => updateDirective(prev, SONG_FIELDS[field].directive, text || null));
  }, [scheduleSync, setFields]);

  return { state: { ...fields, content, formatBadge }, setInitialContent, handleContentChange, setField };
}
