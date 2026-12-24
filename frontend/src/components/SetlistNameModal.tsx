import { Button, Stack, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import type { ContextModalProps } from '@mantine/modals';
import { useI18n } from '../context/I18nContext';
import { setlistNameError } from '../lib/setlistName';
import { MAX_SETLIST_NAME_LENGTH } from '../lib/constants';

export function SetlistNameModal({ context, id, innerProps }: ContextModalProps<{ onSubmit: (name: string) => void }>) {
  const { t } = useI18n();
  const form = useForm({ initialValues: { name: '' }, validate: { name: value => setlistNameError(value, t) } });
  return <form onSubmit={form.onSubmit(({ name }) => { context.closeModal(id); innerProps.onSubmit(name.trim()); })}>
    <Stack><TextInput label={t('setlist.name')} maxLength={MAX_SETLIST_NAME_LENGTH} data-autofocus {...form.getInputProps('name')} /><Button type="submit">{t('setlist.createTitle')}</Button></Stack>
  </form>;
}
