import { useI18n } from '../context/I18nContext';
import { useEditorSave } from '../hooks/useEditorSave';
import { useOffline, useOfflineActivity } from '../context/OfflineContext';
import { Button, Group, Title, Text, Paper } from '@mantine/core';
import { BackButton } from '../components/BackButton';
import { useState, useEffect } from 'react';
import { useApi } from '../hooks/useApi';
import { showStatusNotification as toast } from '../lib/notifications';
import { notifyError } from '../lib/errors';
import { CodeMirrorEditor } from '../components/CodeMirrorEditor';
import { requirePreparedSong } from '../lib/songSubmit';
import type { Song } from '../types';
import type { Navigate } from '../lib/routes';

interface CorrectionViewProps {
  songId: number;
  navigate: Navigate;
}

export function CorrectionView({ songId, navigate }: CorrectionViewProps) {
  const { t } = useI18n();
  const apiCall = useApi();
  const { readOnly } = useOffline();
  useOfflineActivity(true);
  const [content, setContent] = useState('');
  const [original, setOriginal] = useState('');
  const { saving, saveAndLeave, active } = useEditorSave(content !== original);

  useEffect(() => {
    apiCall<Song>('GET', `/api/songs/${songId}`)
      .then((s) => {
        if (!active.current) return;
        const text = s.content.replace(/\r\n?/g, '\n');
        setOriginal(text);
        setContent(text);
      })
      .catch((e) => {
        if (!active.current) return;
        notifyError(e);
        navigate('browse', {}, { leave: true });
      });
  }, [active, songId, apiCall, navigate]);

  const submit = () => {
    if (readOnly) return;
    return saveAndLeave(async () => {
      const prepared = requirePreparedSong(content, { requireLanguage: false });
      await apiCall('POST', `/api/songs/${songId}/correction`, { content: prepared.content });
    }, () => {
      toast(t('correction.submitted'), 'success');
      navigate('song-view', { id: String(songId) }, { leave: true });
    });
  };

  return (
    <div inert={saving}>
      <Group className="action-bar" mb="lg">
        <BackButton onClick={() => navigate('song-view', { id: String(songId) }, { leave: true })}>{t('common.cancel')}</BackButton>
        <Title order={2} size="h3" flex="1 1 160px">{t('correction.title')}</Title>
        <Button size="xs" disabled={readOnly} onClick={submit}>{t('correction.submit')}</Button>
      </Group>
      <Text size="sm" c="dimmed" mb="sm">
        {t('correction.instructions')}
      </Text>
      <Paper withBorder radius="md" mb="sm" style={{ overflow: 'clip' }}>
          <CodeMirrorEditor
            value={content}
            onChange={setContent}
            placeholder={t('correction.placeholder')}
          />
      </Paper>
    </div>
  );
}
