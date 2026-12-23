import { libraryReloadKey } from '../lib/libraryQuery';
import { Button, Group, Text } from '@mantine/core';
import { useLibraryRead } from '../hooks/useLibraryRead';
import { useOffline } from '../context/OfflineContext';
import { SetlistSearch } from '../components/SetlistSearch';
import { IconPlus, IconMusic } from '@tabler/icons-react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { showStatusNotification as toast } from '../lib/notifications';
import { notifyError } from '../lib/errors';
import { useSetlistStore } from '../hooks/useSetlistStore';
import { SetlistCards } from '../components/SetlistCard';
import { EmptyState } from '../components/EmptyState';
import { CardGrid } from '../components/CardGrid';
import { Pagination } from '../components/Pagination';
import { useSetlistSearchFilters } from '../hooks/useSearchSessionValue';
import { LoadErrorAlert } from '../components/LoadErrorAlert';
import { SetlistTabs } from '../components/SetlistTabs';
import { usePaginatedSearch } from '../hooks/usePaginatedSearch';
import { PageTitle } from '../components/PageTitle';
import type { Navigate } from '../lib/routes';
import { localSetlistToListItem } from '../lib/setlists';
import { openSetlistNameModal } from '../components/appModals';

interface SetlistsViewProps {
  navigate: Navigate;
}

export function SetlistsView({ navigate }: SetlistsViewProps) {
  const { user } = useAuth();
  const { t } = useI18n();
  const { readOnly, state: offlineState } = useOffline();
  const { querySetlists } = useLibraryRead();
  const local = !user;
  const store = useSetlistStore(local);

  const filters = useSetlistSearchFilters('setlists');
  const { items: setlists, page, totalPages, loaded, loadError, search, refine, clear, goToPage } = usePaginatedSearch({
    reloadKey: libraryReloadKey(offlineState),
    ...filters.search, listKey: 'setlists', fetchPage: querySetlists, enabled: !local,
  });

  const create = async (name: string) => {
    if (readOnly) return;
    try {
      const id = await store.create(name);
      toast(t('setlist.created'), 'success');
      navigate('setlist-edit', { id });
    } catch (e) { notifyError(e); }
  };

  const query = filters.query.trim() ? filters.query.toLowerCase() : '';
  const visible = !local ? setlists : store.setlists
    .filter(sl => !query || sl.name.toLowerCase().includes(query))
    .map(localSetlistToListItem);

  return (
    <>
      <LoadErrorAlert message={loadError} />
      <Group justify="space-between" mb="lg">
        <PageTitle className="view-title">{t('setlist.title')}</PageTitle>
        <Button disabled={readOnly} size="xs" leftSection={<IconPlus size={14} aria-hidden />} onClick={() => openSetlistNameModal(t('setlist.enterName'), create)}>{t('setlist.newSetlist')}</Button>
      </Group>
      <SetlistTabs value="mine" navigate={navigate} />
      {local && (
        <Text fz={13} c="dimmed" mb={16}>
          These setlists are saved in your browser. Sign in to create server-synced setlists.
        </Text>
      )}
      <SetlistSearch filters={filters} search={search} clear={clear} refine={refine} local={local} />
      <CardGrid>
        {!loadError && loaded && (
          visible.length === 0 ? (
            <EmptyState icon={<IconMusic size={56} aria-hidden />} text={t('setlist.noSetlists')} />
          ) : (
            <SetlistCards setlists={visible} navigate={navigate} scope="mine" />
          )
        )}
      </CardGrid>
      {!local && (
        <Pagination page={page} totalPages={totalPages} onPageChange={goToPage} />
      )}
    </>
  );
}
