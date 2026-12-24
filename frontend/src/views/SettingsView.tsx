import type { User } from '../types';
import { McpTokenSettings } from '../components/McpTokenSettings';
import { OfflineLibrarySettings } from '../components/OfflineLibrarySettings';
import { useOffline } from '../context/OfflineContext';
import { Box, Group, Text, Select, Pill, Button, PasswordInput, TextInput, Stack } from '@mantine/core';
import { useForm } from '@mantine/form';
import { useDisclosure } from '@mantine/hooks';
import { useState } from 'react';
import { useSettingLoad } from '../hooks/useSettingLoad';
import { LoadErrorAlert } from '../components/LoadErrorAlert';
import { useApi } from '../hooks/useApi';
import { useBusyAction } from '../hooks/useBusyAction';
import { useStatusMessage } from '../hooks/useStatusMessage';
import { StatusText } from '../components/StatusText';
import { downloadBlob } from '../lib/download';
import { errorMessage } from '../lib/errors';
import { languageName, languageOptions } from '../lib/languages';
import { useDemo } from '../context/DemoContext';
import { useAuth } from '../context/AuthContext';
import { exportSongsBlob } from '../lib/api';
import { ImportModal } from '../components/ImportModal';
import { MAX_PREFERRED_LANGUAGES, MIN_PASSWORD_LENGTH } from '../lib/constants';
import { PageTitle } from '../components/PageTitle';
import { SettingsSection } from '../components/SettingsSection';
import { getLoginMethods, getLanguages } from '../lib/settingsApi';
import { useI18n } from '../context/I18nContext';

export function SettingsView() {
  const { user } = useAuth();
  return <AccountSettings key={user?.sessionId} />;
}

function GoogleSettings() {
  const { t } = useI18n();
  const { data } = useSettingLoad(getLoginMethods);
  const { run, busy } = useBusyAction({ lockOnSuccess: true });
  const call = useApi();
  const link = () => run(async () => {
    const { url } = await call<{ url: string }>('POST', '/api/auth/link-google', {});
    sessionStorage.removeItem('cv_mcp_login');
    location.assign(url);
  });
  if (!data?.googleStatus) return null;
  return <SettingsSection title={t('settings.google')}>
    {data.googleStatus === 'available' ? <Stack gap="sm">
      <Text size="sm">{t('settings.googleHelp')}</Text>
      <Button variant="default" onClick={link} loading={busy}>{t('settings.linkGoogle')}</Button>
    </Stack> : <Text size="sm">{data.googleStatus === 'verified' ? t('settings.googleVerified') :
      t('settings.googleLinked')}</Text>}
  </SettingsSection>;
}

function AccountSettings() {
  const { readOnly } = useOffline();
  const { t, tReplace } = useI18n();
  const apiCall = useApi();
  const { demoMode } = useDemo();
  const { user, isAdmin, login } = useAuth();
  const [name, setName] = useState(user?.displayName === user?.username ? '' : user?.displayName || '');
  const nameStatus = useStatusMessage();
  const nameAction = useBusyAction();
  const updateName = () => nameAction.run(async () => {
    const account = await apiCall<User>('PUT', '/api/settings/display-name', { displayName: name });
    login(account);
    nameStatus.succeed(t('settings.nameSaved'));
  }, e => nameStatus.fail(errorMessage(e)));
  const passwordForm = useForm({
    initialValues: { currentPw: '', newPw: '', confirmPw: '' },
    validate: {
      currentPw: value => value ? null : t('settings.required'),
      newPw: value => value.length >= MIN_PASSWORD_LENGTH ? null : tReplace('settings.passwordTooShort', { count: MIN_PASSWORD_LENGTH }),
      confirmPw: (value, values) => value === values.newPw ? null : t('settings.passwordMismatch'),
    },
  });
  const { currentPw, newPw } = passwordForm.values;
  const pwStatus = useStatusMessage();
  const exportStatus = useStatusMessage();
  const passwordAction = useBusyAction();
  const exportAction = useBusyAction();
  const [showImport, { open: openImport, close: closeImport }] = useDisclosure(false);

  const changePassword = () => passwordAction.run(async () => {
    pwStatus.clear();
    const account = await apiCall<User>('PUT', '/api/auth/password', { current_password: currentPw, new_password: newPw });
    if (account?.sessionId) login(account);
    pwStatus.succeed(t('settings.passwordChanged'));
    passwordForm.reset();
  }, (e) => pwStatus.fail(errorMessage(e)));

  const handleExport = () => {
    const sessionId = user?.sessionId;
    if (!sessionId) return;
    void exportAction.run(async () => {
      exportStatus.clear();
      const { blob, filename } = await exportSongsBlob(sessionId);
      downloadBlob(blob, filename);
    }, (e) => exportStatus.fail(errorMessage(e)));
  };

  return (
    <>
      <Group justify="space-between" mb="lg"><PageTitle className="view-title">{t('settings.title')}</PageTitle></Group>
      <OfflineLibrarySettings />
      <Box component="fieldset" disabled={readOnly} bd={0} p={0} m={0} miw={0} mt="lg">
      <div className="settings-grid">
        {!demoMode && user && <GoogleSettings />}
        {!demoMode && user && <McpTokenSettings />}
        {user && <SettingsSection title={t('settings.profile')}>
          <Stack gap="sm" renderRoot={props => <form {...props} onSubmit={event => { event.preventDefault(); void updateName(); }} />}>
            <TextInput label={t('settings.displayName')} placeholder={user.username} maxLength={80} value={name}
              description={t('settings.nameHelp')}
              onChange={event => setName(event.currentTarget.value)} />
            <Button style={{ alignSelf: 'flex-start' }} type="submit" loading={nameAction.busy}>{t('settings.saveName')}</Button>
            <StatusText status={nameStatus.status} />
          </Stack>
        </SettingsSection>}
        {user?.passwordEnabled !== false && <SettingsSection title={t('settings.changePassword')}>
          {demoMode ? (
            <Text size="sm" c="dimmed">{t('common.demoDisabled')}</Text>
          ) : (
            <Stack gap="sm" renderRoot={(props) => <form {...props} onSubmit={passwordForm.onSubmit(changePassword)} />}>
              <PasswordInput label={t('settings.currentPassword')} {...passwordForm.getInputProps('currentPw')} autoComplete="current-password" />
              <PasswordInput
                label={t('settings.newPassword')}
                description={tReplace('settings.passwordMinimum', { count: MIN_PASSWORD_LENGTH })}
                {...passwordForm.getInputProps('newPw')}
                autoComplete="new-password"
              />
              <PasswordInput label={t('settings.confirmPassword')} {...passwordForm.getInputProps('confirmPw')} autoComplete="new-password" />
              <Button style={{ alignSelf: 'flex-start' }} type="submit" loading={passwordAction.busy} disabled={passwordAction.busy}>{t('settings.changePassword')}</Button>
              <StatusText status={pwStatus.status} />
            </Stack>
          )}
        </SettingsSection>}

        <SettingsSection title={t('settings.languages')}>
          <Text size="sm" c="dimmed" mb="sm">
            {t('settings.languagesHelp')}
          </Text>
          <LanguageSettings />
        </SettingsSection>

        <SettingsSection title={isAdmin ? t('settings.importExport') : t('settings.exportSongs')}>
          <Text size="sm" c="dimmed" mb="sm">
            {t('settings.exportHelp')}
            {isAdmin ? ' ' + t('settings.importHelp') : ''}
          </Text>
          <Stack gap="sm">
            <Group className="action-bar">
              {isAdmin && (
                <Button size="xs" onClick={openImport}>{t('admin.importSongs')}</Button>
              )}
              <Button size="xs" onClick={handleExport} disabled={exportAction.busy}>
                {exportAction.busy ? t('settings.exporting') : t('settings.exportSongs')}
              </Button>
            </Group>
            <StatusText status={exportStatus.status} />
          </Stack>
          <ImportModal opened={showImport} onClose={closeImport} />
        </SettingsSection>
      </div>
      </Box>
    </>
  );
}

function SettingLoadFeedback({ state, retry, message }: { state: 'loading' | 'error'; retry: () => void; message: string }) {
  const { t } = useI18n();
  if (state === 'loading') return <Text size="sm" c="dimmed">{t('common.loading')}</Text>;
  return <Box>
    <LoadErrorAlert message={message} />
    <Button mih="var(--touch-target)" variant="default" onClick={retry}>{t('common.retry')}</Button>
  </Box>;
}

function LanguageSettings() {
  const { t, tReplace } = useI18n();
  const setting = useSettingLoad(getLanguages);
  if (setting.state !== 'ready') {
    return <SettingLoadFeedback state={setting.state} retry={setting.retry} message={t('settings.languagesLoadError')} />;
  }
  const { data: languages, busy, save, feedback } = setting;
  const update = (next: string[]) => save(next, call => call('PUT', '/api/settings/languages', { languages: next }), t('settings.saved'));

  return <Stack gap="sm">
    <Group gap="xs">
      {languages.map(code => (
        <Pill key={code} size="md" withRemoveButton onRemove={() => update(languages.filter(c => c !== code))}
          removeButtonProps={{ disabled: busy, 'aria-label': tReplace('settings.removeLanguage', { name: languageName(code) }), 'aria-hidden': false, tabIndex: 0 }}>
          {languageName(code)}
        </Pill>
      ))}
      {languages.length === 0 && <Text size="sm" c="dimmed">{t('settings.noLanguages')}</Text>}
    </Group>
    {languages.length < MAX_PREFERRED_LANGUAGES && (
      <Select searchable label={t('settings.addLanguage')} placeholder={t('settings.searchLanguages')} value={null} disabled={busy}
        data={languageOptions(code => !languages.includes(code))}
        onChange={value => { if (value && !languages.includes(value)) void update([...languages, value]); }} />
    )}
    <StatusText status={feedback.status} />
  </Stack>;
}
