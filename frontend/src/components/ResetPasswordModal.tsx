import { useI18n } from '../context/I18nContext';
import { Button, PasswordInput, Stack } from '@mantine/core';
import { useForm } from '@mantine/form';
import type { ContextModalProps } from '@mantine/modals';
import { MIN_PASSWORD_LENGTH } from '../lib/constants';

export function ResetPasswordModal({ context, id, innerProps }: ContextModalProps<{ onSubmit: (password: string) => void }>) {
  const { t, tReplace } = useI18n();
  const form = useForm({ initialValues: { password: '' }, validate: { password: value => value.length >= MIN_PASSWORD_LENGTH ? null : tReplace('admin.passwordMinimum', { count: MIN_PASSWORD_LENGTH }) } });
  return <form onSubmit={form.onSubmit(({ password }) => { context.closeModal(id); innerProps.onSubmit(password); })}>
    <Stack><PasswordInput label={t('admin.newPassword')} data-autofocus autoComplete="new-password" {...form.getInputProps('password')} /><Button type="submit">{t('admin.resetPasswordButton')}</Button></Stack>
  </form>;
}
