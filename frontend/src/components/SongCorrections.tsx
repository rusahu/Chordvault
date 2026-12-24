import { useEffect, useState } from 'react';
import { Box, Divider } from '@mantine/core';
import { useI18n } from '../context/I18nContext';
import { useApi } from '../hooks/useApi';
import { confirmAction } from '../lib/errors';
import { showStatusNotification as toast } from '../lib/notifications';
import { ApiError } from '../lib/api';
import type { Song, Correction } from '../types';
import { CorrectionReviewCard } from './CorrectionReviewCard';
import { SectionTitle } from './SectionTitle';

interface Props {
  song: Song;
  readOnly: boolean;
  onApprove: (targetId?: number) => Promise<void>;
}

export function SongCorrections({ song, readOnly, onApprove }: Props) {
  const call = useApi();
  const { t, tReplace } = useI18n();
  const [corrections, setCorrections] = useState<Correction[]>([]);

  useEffect(() => {
    let active = true;
    call<Correction[]>('GET', `/api/songs/${song.id}/corrections`)
      .then(list => { if (active) setCorrections(list); })
      .catch(error => {
        if (active && error instanceof ApiError && [401, 403, 404].includes(error.status)) setCorrections([]);
      });
    return () => { active = false; };
  }, [call, song]);

  const remove = (id: number) => setCorrections(list => list.filter(item => item.id !== id));
  const approve = (id: number, targetId?: number) => confirmAction(t('correction.confirmApprove'), async () => {
    await call('PUT', `/api/corrections/${id}/approve`, targetId ? { target_id: targetId } : undefined);
    remove(id);
    toast(t('correction.approved'), 'success');
    await onApprove(targetId);
  });
  const reject = (id: number) => confirmAction(t('correction.confirmReject'), async () => {
    await call('DELETE', `/api/corrections/${id}`);
    remove(id);
    toast(t('correction.rejected'), 'success');
  });

  if (!corrections.length) return null;
  return <Box mt={32}>
    <Divider mb={16} />
    <SectionTitle>{tReplace('admin.pendingCorrections', { count: corrections.length })}</SectionTitle>
    {corrections.map(c => (
      <CorrectionReviewCard key={c.id} correction={c} readOnly={readOnly} approve={approve} reject={reject} />
    ))}
  </Box>;
}
