import { Alert, Button, Group } from '@mantine/core';
import { useOffline } from '../context/OfflineContext';
import { SetlistSearch } from '../components/SetlistSearch';
import { IconSearch } from '@tabler/icons-react';
import { useCallback } from 'react';
import { useApi } from '../hooks/useApi';
import { useI18n } from '../context/I18nContext';
import { SetlistCards } from '../components/SetlistCard';
import { EmptyState } from '../components/EmptyState';
import { CardGrid } from '../components/CardGrid';
import { Pagination } from '../components/Pagination';
import type { SetlistListItem } from '../types';
import { useSetlistSearchFilters } from '../hooks/useSearchSessionValue';
import { LoadErrorAlert } from '../components/LoadErrorAlert';
import { SetlistTabs } from '../components/SetlistTabs';
import { usePaginatedSearch } from '../hooks/usePaginatedSearch';
import { libraryQueryString } from '../lib/libraryQuery';
import type { LibraryPage, LibraryQuery } from '../types/offline';
import { PageTitle } from '../components/PageTitle';
import type { Navigate } from '../lib/routes';

interface PublicSetlistsViewProps {
  navigate: Navigate;
}

export function PublicSetlistsView({ navigate }: PublicSetlistsViewProps) {
  const { readOnly } = useOffline();
  const apiCall = useApi();
  const { t } = useI18n();
  const filters = useSetlistSearchFilters('publicsetlists');
  const fetchPublicSetlists = useCallback((filters: LibraryQuery) =>
    apiCall<LibraryPage<SetlistListItem, 'setlists'>>('GET', `/api/setlists/public${libraryQueryString(filters)}`), [apiCall]);
  const { items: setlists, page, totalPages, loaded, loadError, search, refine, clear, goToPage } = usePaginatedSearch({
    ...filters.search, listKey: 'setlists', fetchPage: fetchPublicSetlists,
  });

  const { query, dateFrom, dateTo } = filters;
  const showSearch = !!loadError || !!query || !!dateFrom || !!dateTo || !loaded || setlists.length > 0 || page > 1;

  if (readOnly) return <Alert>Other people’s setlists are available online. Open My Setlists to use your download.<Button mt="sm" display="block" onClick={() => navigate('setlists')}>My Setlists</Button></Alert>;

  return (
    <>
      <LoadErrorAlert message={loadError} />
      <Group justify="space-between" mb="lg">
        <PageTitle className="view-title">{t('setlist.browseSetlists')}</PageTitle>
      </Group>
      <SetlistTabs value="public" navigate={navigate} />
      {showSearch && <SetlistSearch filters={filters} search={search} clear={clear} refine={refine} />}
      {!loadError && loaded && setlists.length === 0 ? (
        <EmptyState icon={<IconSearch size={56} aria-hidden />} text={t('setlist.noPublicSetlists')} />
      ) : (
        <>
          <CardGrid>
            <SetlistCards setlists={setlists} navigate={navigate} scope="public" />
          </CardGrid>
          <Pagination page={page} totalPages={totalPages} onPageChange={goToPage} />
        </>
      )}
    </>
  );
}
