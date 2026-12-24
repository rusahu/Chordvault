import { Badge, Box, Button, Group } from '@mantine/core';
import { SectionTitle } from '../components/SectionTitle';
import { ListCard } from '../components/ListCard';
import { CardGrid } from '../components/CardGrid';
import { modals } from '@mantine/modals';
import { useState, useEffect, useCallback } from 'react';
import { useApi } from '../hooks/useApi';
import { useBusyAction } from '../hooks/useBusyAction';
import { confirmAction, notifyError } from '../lib/errors';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { showStatusNotification as toast } from '../lib/notifications';
import { Loading } from '../components/Loading';
import type { AdminStats, AdminUser } from '../types';
import type { PendingCorrectionSummary } from '../types/PendingCorrectionSummary';
import { languageName } from '../lib/languages';
import { PageTitle } from '../components/PageTitle';
import { AdminTags } from '../components/AdminTags';
import { AdminInvites } from '../components/AdminInvites';
import { AdminUserCard } from '../components/AdminUserCard';
import { StatCard } from '../components/StatCard';
import { StatGrid } from '../components/StatGrid';
import { ROLES } from '../lib/constants';
import { formatDbDate } from '../lib/format';
import type { Navigate } from '../lib/routes';

interface AdminViewProps {
  navigate: Navigate;
}

export function AdminView({ navigate }: AdminViewProps) {
  const apiCall = useApi();
  const { user, isAdmin } = useAuth();
  const { t, tReplace } = useI18n();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [corrections, setCorrections] = useState<PendingCorrectionSummary[]>([]);
  const { busy, run: runAction } = useBusyAction();

  const load = useCallback(async () => {
    try {
      const [s, u, c] = await Promise.all([
        apiCall<AdminStats>('GET', '/api/admin/stats'),
        apiCall<AdminUser[]>('GET', '/api/admin/users'),
        apiCall<PendingCorrectionSummary[]>('GET', '/api/admin/corrections'),
      ]);
      setStats(s); setUsers(u); setCorrections(c);
    } catch (e) { notifyError(e); navigate('my-songs', {}, { leave: true }); }
  }, [apiCall, navigate]);

  useEffect(() => {
    if (!isAdmin) { navigate('my-songs', {}, { leave: true }); return; }
    load();
  }, [isAdmin, navigate, load]);

  const confirmThenReload = (message: string, request: () => Promise<unknown>, successText: string) =>
    confirmAction(message, () => runAction(async () => {
      await request();
      toast(successText, 'success');
      await load();
    }));

  const setRole = (userId: number, role: string) => {
    const promote = role === ROLES.ADMIN;
    confirmThenReload(promote ? t('admin.confirmPromote') : t('admin.confirmDemote'),
      () => apiCall('PUT', `/api/admin/users/${userId}/role`, { role }), promote ? t('admin.userPromoted') : t('admin.userDemoted'));
  };

  const setDisabled = (userId: number, disabled: boolean) => confirmThenReload(disabled ? t('admin.confirmDisable') : t('admin.confirmEnable'),
    () => apiCall('PUT', `/api/admin/users/${userId}/disabled`, { disabled }), disabled ? t('admin.userDisabled') : t('admin.userEnabled'));

  const deleteUser = (userId: number, username: string) => confirmThenReload(tReplace('admin.confirmDeleteUser', { username }),
    () => apiCall('DELETE', `/api/admin/users/${userId}`), t('admin.userDeleted'));

  const deleteSong = (songId: number, title: string) => confirmThenReload(tReplace('admin.confirmDeleteSong', { title }),
    () => apiCall('DELETE', `/api/admin/songs/${songId}`), t('admin.songDeleted'));

  const resetPassword = (userId: number, username: string) => modals.openContextModal({ modal: 'resetPassword', title: tReplace('admin.resetPasswordPrompt', { username }), innerProps: { onSubmit: (newPassword: string) => runAction(async () => {
    await apiCall('PUT', `/api/admin/users/${userId}/password`, { password: newPassword });
    toast(t('admin.passwordReset'), 'success');
  }) } });

  if (!stats) return <Loading />;

  return (
    <>
      <Group justify="space-between" mb="lg"><PageTitle className="view-title">{t('admin.title')}</PageTitle></Group>
      <StatGrid>
        <StatCard value={stats.userCount} label={t('admin.users')} />
        <StatCard value={stats.songCount} label={t('admin.songs')} />
        {stats.pendingCount > 0 && <StatCard value={stats.pendingCount} label={t('admin.pendingTitle')} />}
        {stats.noFormatCount > 0 && <StatCard value={stats.noFormatCount} label={t('admin.noChords')} />}
      </StatGrid>

      {stats.languageDistribution && stats.languageDistribution.length > 0 && (
        <Box mt={16}>
          <SectionTitle>{t('admin.languages')}</SectionTitle>
          <StatGrid>
            {stats.languageDistribution.map(({ language, count }) => (
              <StatCard key={language} value={count} label={language ? languageName(language) : t('admin.notSet')} />
            ))}
          </StatGrid>
        </Box>
      )}

      <AdminInvites refreshKey={users} />

      <AdminTags />

      <SectionTitle>{t('admin.users')}</SectionTitle>

      <CardGrid mb={28}>
        {users.map((u) => (
          <AdminUserCard key={u.id} target={u} actor={user} busy={busy}
            onSetRole={setRole} onResetPassword={resetPassword} onSetDisabled={setDisabled} onDelete={deleteUser} />
        ))}
      </CardGrid>

      {stats.recentSongs.length > 0 && (
        <>
          <SectionTitle>{t('admin.recentSongs')}</SectionTitle>
          <CardGrid>
            {stats.recentSongs.map((s) => (
              <ListCard
                key={s.id}
                title={s.title}
                meta={<>{s.artist ? `${s.artist} · ` : ''}@{s.username} · {formatDbDate(s.created_at)}</>}
                onClick={() => navigate('song-view', { id: String(s.id) })}
                actions={<Button color="red" size="xs" disabled={busy} aria-label={`${t('admin.delete')} ${s.title}`} onClick={() => deleteSong(s.id, s.title)}>{t('admin.delete')}</Button>}
              />
            ))}
          </CardGrid>
        </>
      )}

      {corrections.length > 0 && (
        <>
          <SectionTitle>{tReplace('admin.pendingCorrections', { count: corrections.length })}</SectionTitle>
          <CardGrid>
            {corrections.map((c) => (
              <ListCard
                key={c.id}
                title={c.title}
                meta={<>{tReplace('admin.bySubmitter', { username: c.submitter })} · {formatDbDate(c.created_at)}</>}
                onClick={() => navigate('song-view', { id: String(c.parent_id) })}
                actions={<Badge color="yellow">{c.needs_target ? t('admin.selectArrangement') : t('admin.pending')}</Badge>}
              />
            ))}
          </CardGrid>
        </>
      )}
    </>
  );
}
