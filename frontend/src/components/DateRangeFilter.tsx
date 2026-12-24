import { useI18n } from '../context/I18nContext';
import { TextInput } from '@mantine/core';
import { SearchRow } from './SearchRow';

export interface DateRange { dateFrom: string; dateTo: string }

export function DateRangeFilter({ dateFrom, dateTo, onChange }: DateRange & { onChange: (range: DateRange) => void }) {
  const { t } = useI18n();
  return (
    <SearchRow mt={-10}>
      <TextInput label={t('songs.from')} type="date" flex={1} miw={0} value={dateFrom} onChange={(e) => onChange({ dateFrom: e.target.value, dateTo })} />
      <TextInput label={t('songs.to')} type="date" flex={1} miw={0} value={dateTo} onChange={(e) => onChange({ dateFrom, dateTo: e.target.value })} />
    </SearchRow>
  );
}
