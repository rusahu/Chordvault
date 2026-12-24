import { useI18n } from '../context/I18nContext';
import { Select } from '@mantine/core';
import { languageOptions } from '../lib/languages';

interface LanguagePickerProps {
  value: string;
  onChange: (code: string) => void;
  preferredLanguages: string[];
}

export function LanguagePicker({ value, onChange, preferredLanguages }: LanguagePickerProps) {
  const { t } = useI18n();
  const items = (preferred: boolean) => languageOptions(code => preferredLanguages.includes(code) === preferred);
  return <Select label={t('songs.language')} aria-label={t('songEdit.language')} placeholder={t('songEdit.selectLanguage')} searchable allowDeselect={false}
    value={value || null} onChange={(next) => { if (next) onChange(next); }}
    data={[{ group: t('settings.languages'), items: items(true) }, { group: t('settings.otherLanguages'), items: items(false) }]}
    nothingFoundMessage={t('settings.noMatches')} />;
}
