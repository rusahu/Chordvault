import { Button } from '@mantine/core';
import { IconCalendar } from '@tabler/icons-react';
import { useI18n } from '../context/I18nContext';
import type { useSetlistSearchFilters } from '../hooks/useSearchSessionValue';
import type { LibraryQuery } from '../types/offline';
import { DateRangeFilter, type DateRange } from './DateRangeFilter';
import { FilterToggle } from './FilterToggle';
import { SearchField } from './SearchField';
import { SearchRow } from './SearchRow';

interface SetlistSearchProps {
  filters: ReturnType<typeof useSetlistSearchFilters>;
  search: () => void;
  clear: () => void;
  refine: (patch: LibraryQuery) => void;
  local?: boolean;
}

export function SetlistSearch({ filters, search, clear, refine, local = false }: SetlistSearchProps) {
  const { t } = useI18n();
  const { query, setQuery, dateFrom, dateTo, setDates, showDates, toggleDates } = filters;
  function changeQuery(value: string) {
    setQuery(value);
    if (local) refine({ q: value });
  }
  function changeDates(range: DateRange) {
    setDates(range);
    refine(range);
  }

  return (
    <>
      <SearchRow>
        <SearchField label={t('setlist.searchPlaceholder')} value={query} onChange={changeQuery} onSearch={search} onClear={clear} />
        <Button variant="default" size="sm" onClick={search}>{t('songs.search')}</Button>
        {!local && <FilterToggle label={t('setlist.filterDate')} icon={<IconCalendar size={18} aria-hidden />} pressed={showDates} onToggle={toggleDates} />}
      </SearchRow>
      {!local && showDates && <DateRangeFilter dateFrom={dateFrom} dateTo={dateTo} onChange={changeDates} />}
    </>
  );
}
