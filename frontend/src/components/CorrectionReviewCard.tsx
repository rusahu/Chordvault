import { useI18n } from '../context/I18nContext';
import { useState } from 'react';
import { Box, Button, Group, NativeSelect, Paper, ScrollArea, Text } from '@mantine/core';
import type { Correction } from '../types';
import { renderChordPro } from '../lib/chords';
import { formatDbDate } from '../lib/format';

type Props = {
  correction: Correction;
  readOnly: boolean;
  approve: (id: number, targetId?: number) => void;
  reject: (id: number) => void;
};

export function CorrectionReviewCard({ correction, readOnly, approve, reject }: Props) {
  const { t } = useI18n();
  const [target, setTarget] = useState('');
  const targetId = correction.targets?.find(item => String(item.id) === target)?.id;
  return (
    <Paper withBorder className="correction-card" bg="var(--ui-card-bg)" radius={12} p={16} mb={12} shadow="sm">
      <Group justify="space-between" gap={8} mb={12} c="dimmed" fz={13}>
        <span>{correction.display_name || '@' + correction.username} &middot; {formatDbDate(correction.created_at)}</span>
        <Group gap={8}>
          <Button size="xs" disabled={readOnly || (correction.needs_target && !targetId)} onClick={() => approve(correction.id, targetId)}>{t('correction.approve')}</Button>
          <Button color="red" size="xs" disabled={readOnly} onClick={() => reject(correction.id)}>{t('correction.reject')}</Button>
        </Group>
      </Group>
      {correction.needs_target && (
        <Box mb="sm">
          <Text size="sm">{t('correction.earlier')}</Text>
          <NativeSelect label={t('correction.target')} value={target} onChange={e => setTarget(e.currentTarget.value)}>
            <option value="">{t('correction.select')}</option>
            {correction.targets?.map(item => <option key={item.id} value={item.id}>{item.title} ({item.display_name || '@' + item.username}, #{item.id})</option>)}
          </NativeSelect>
        </Box>
      )}
      <Paper withBorder radius={8} bg="var(--bg)">
        <ScrollArea.Autosize mah={300}>
          <Box p={12} dangerouslySetInnerHTML={{ __html: renderChordPro(correction.content, 0, false) }} />
        </ScrollArea.Autosize>
      </Paper>
    </Paper>
  );
}
