import { Button, Group, Paper, SegmentedControl, Stack } from '@mantine/core';
import type { EditorView } from '@codemirror/view';
import { CodeMirrorEditor } from './CodeMirrorEditor';
import { MoveChordsView } from './MoveChordsView';
import { useRef, useState, type Ref } from 'react';
import { useSetlistDraftGuard, type RequestLeave } from '../hooks/useSetlistDraftGuard';
import { useApi } from '../hooks/useApi';
import { useI18n } from '../context/I18nContext';
import { showStatusNotification as toast } from '../lib/notifications';
import { useEditorSave } from '../hooks/useEditorSave';
import { createSongVersion } from '../lib/songSubmit';
import { entryContent } from '../lib/setlistKeys';
import type { SetlistEntry } from '../types';

interface SetlistEntryEditorProps {
  ref?: Ref<RequestLeave>;
  blockHash?: Ref<() => boolean>;
  setlistId: number | string;
  entry: SetlistEntry;
  onSaved: (content: string) => void;
  onCancel: () => void;
}

/** Edits what one setlist entry plays: for this setlist only, or also as a new version of the song. */
export function SetlistEntryEditor({ ref, blockHash, setlistId, entry, onSaved, onCancel }: SetlistEntryEditorProps) {
  const apiCall = useApi();
  const { t } = useI18n();
  const [original] = useState(() => entryContent(entry).replace(/\r\n?/g, '\n'));
  const [content, setContent] = useState(original);
  const { saving, saveAndLeave } = useEditorSave(content !== original);
  useSetlistDraftGuard(ref, blockHash, content !== original, saving);
  const created = useRef<{ draft: string; saved: string } | null>(null);
  const [editorView, setEditorView] = useState<EditorView | null>(null);
  const [mode, setMode] = useState<'text' | 'move'>('text');

  const saveOverride = (override: string) => apiCall('PUT', `/api/setlists/${setlistId}/entries/${entry.entry_id}`, { content_override: override });

  const saveToSetlist = () => saveAndLeave(async () => {
    await saveOverride(content);
    onSaved(content);
    toast(t('setlist.editSaved'), 'success');
  });

  const saveAsVersion = () => saveAndLeave(async () => {
    // A retry after a failed override must not create a second version.
    if (created.current?.draft !== content) {
      const version = await createSongVersion(apiCall, entry.song_id, content, { requireLanguage: false });
      created.current = { draft: content, saved: version.content };
    }
    const { saved } = created.current;
    await saveOverride(saved);
    onSaved(saved);
    toast(t('setlist.versionCreated'), 'success');
  });

  return (
    <Stack gap="sm" inert={saving}>
      <SegmentedControl size="xs" value={mode} onChange={(v) => setMode(v as 'text' | 'move')}
        data={[{ value: 'text', label: t('moveChords.text') }, { value: 'move', label: t('moveChords.mode') }]} />
      <Paper withBorder radius="md" style={{ overflow: 'clip' }}>
        {/* Stays mounted in Move chords mode: the move view edits through it, and its undo history survives. */}
        <div hidden={mode === 'move'}>
          <CodeMirrorEditor value={content} onChange={setContent} ariaLabel="Setlist chord sheet" autoFocus onViewReady={setEditorView} />
        </div>
        {mode === 'move' && editorView && <MoveChordsView view={editorView} content={content} />}
      </Paper>
      <Group gap="xs">
        <Button size="xs" onClick={saveToSetlist}>{t('setlist.saveToSetlist')}</Button>
        <Button variant="default" size="xs" onClick={saveAsVersion}>{t('setlist.saveAsVersion')}</Button>
        <Button variant="default" size="xs" onClick={onCancel}>{t('songEdit.cancel')}</Button>
      </Group>
    </Stack>
  );
}
