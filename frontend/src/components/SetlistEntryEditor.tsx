import { updateSetlistEntry } from '../lib/setlists';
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
  const { saving, saveAndLeave, active } = useEditorSave(content !== original);
  useSetlistDraftGuard(ref, blockHash, content !== original, saving);
  const created = useRef<{ draft: string; saved: string } | null>(null);
  const [editorView, setEditorView] = useState<EditorView | null>(null);
  const [mode, setMode] = useState<'text' | 'move'>('text');

  const save = (asVersion: boolean) => saveAndLeave(async () => {
    let override = content;
    if (asVersion) {
      // A retry after a failed override must not create a second version.
      if (created.current?.draft !== content) {
        const version = await createSongVersion(apiCall, entry.song_id, content, { requireLanguage: false });
        if (!active.current) return;
        created.current = { draft: content, saved: version.content };
      }
      override = created.current.saved;
    }
    await updateSetlistEntry(apiCall, setlistId, entry.entry_id, { content_override: override });
    return override;
  }, override => {
    if (override === undefined) return;
    onSaved(override);
    toast(asVersion ? t('setlist.versionCreated') : t('setlist.editSaved'), 'success');
  });

  return (
    <Stack gap="sm" inert={saving}>
      <SegmentedControl size="xs" value={mode} onChange={(v) => setMode(v as 'text' | 'move')}
        data={[{ value: 'text', label: t('moveChords.text') }, { value: 'move', label: t('moveChords.mode') }]} />
      <Paper withBorder radius="md" style={{ overflow: 'clip' }}>
        {/* Stays mounted in Move chords mode: the move view edits through it, and its undo history survives. */}
        <div hidden={mode === 'move'}>
          <CodeMirrorEditor value={content} onChange={setContent} ariaLabel={t('setlist.chordSheet')} autoFocus onViewReady={setEditorView} />
        </div>
        {mode === 'move' && editorView && <MoveChordsView view={editorView} content={content} />}
      </Paper>
      <Group className="action-bar entry-editor-actions" gap="xs">
        <Button size="xs" onClick={() => save(false)}>{t('setlist.saveToSetlist')}</Button>
        <Button variant="default" size="xs" onClick={() => save(true)}>{t('setlist.saveAsVersion')}</Button>
        <Button variant="default" size="xs" onClick={onCancel}>{t('songEdit.cancel')}</Button>
      </Group>
    </Stack>
  );
}
