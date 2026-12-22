import { OfflineLibrarySettings } from '../components/OfflineLibrarySettings';
import { useOffline } from '../context/OfflineContext';
import { Anchor, Box, Group, Text, Select, Pill, Button, PasswordInput, Stack, Textarea } from '@mantine/core';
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
import { GeminiKeySettings } from '../components/GeminiKeySettings';
import { MAX_PREFERRED_LANGUAGES, MAX_OCR_PROMPT, MIN_PASSWORD_LENGTH } from '../lib/constants';
import { PageTitle } from '../components/PageTitle';
import { SettingsSection } from '../components/SettingsSection';
import { ModelSelect } from '../components/ModelSelect';
import { getLanguages, getOcrModels, getOcrPrompt } from '../lib/settingsApi';
import { useI18n } from '../context/I18nContext';

export function SettingsView() {
  const { user } = useAuth();
  return <AccountSettings key={user?.token} />;
}

function AccountSettings() {
  const { readOnly } = useOffline();
  const { t, tReplace } = useI18n();
  const apiCall = useApi();
  const { demoMode } = useDemo();
  const { user, isAdmin } = useAuth();
  const passwordForm = useForm({ initialValues: { currentPw: '', newPw: '', confirmPw: '' }, validate: { currentPw: value => value ? null : 'All fields are required', newPw: value => value.length >= MIN_PASSWORD_LENGTH ? null : `New password must be at least ${MIN_PASSWORD_LENGTH} characters`, confirmPw: (value, values) => value === values.newPw ? null : 'New passwords do not match' } });
  const { currentPw, newPw } = passwordForm.values;
  const pwStatus = useStatusMessage();
  const exportStatus = useStatusMessage();
  const passwordAction = useBusyAction();
  const exportAction = useBusyAction();
  const [showImport, { open: openImport, close: closeImport }] = useDisclosure(false);

  const changePassword = () => passwordAction.run(async () => {
    pwStatus.clear();
    await apiCall('PUT', '/api/auth/password', { current_password: currentPw, new_password: newPw });
    pwStatus.succeed('Password changed successfully');
    passwordForm.reset();
  }, (e) => pwStatus.fail(errorMessage(e)));

  const handleExport = () => {
    const token = user?.token;
    if (!token) return;
    void exportAction.run(async () => {
      exportStatus.clear();
      const { blob, filename } = await exportSongsBlob(token);
      downloadBlob(blob, filename);
    }, (e) => exportStatus.fail(errorMessage(e)));
  };

  return (
    <>
      <Group justify="space-between" mb="lg"><PageTitle className="view-title">Settings</PageTitle></Group>
      <OfflineLibrarySettings />
      <Box component="fieldset" disabled={readOnly} bd={0} p={0} m={0} miw={0} mt="lg">
      <div className="settings-grid">
        <SettingsSection title="Change Password">
          {demoMode ? (
            <Text size="sm" c="dimmed">{t('common.demoDisabled')}</Text>
          ) : (
            <Stack gap="sm" renderRoot={(props) => <form {...props} onSubmit={passwordForm.onSubmit(changePassword)} />}>
              <PasswordInput label={<>Current Password</>} {...passwordForm.getInputProps('currentPw')} autoComplete="current-password" />
              <PasswordInput
                label={<>New Password</>}
                description={tReplace('settings.passwordMinimum', { count: MIN_PASSWORD_LENGTH })}
                {...passwordForm.getInputProps('newPw')}
                autoComplete="new-password"
              />
              <PasswordInput label={<>Confirm New Password</>} {...passwordForm.getInputProps('confirmPw')} autoComplete="new-password" />
              <Button style={{ alignSelf: 'flex-start' }} type="submit" loading={passwordAction.busy} disabled={passwordAction.busy}>Change Password</Button>
              <StatusText status={pwStatus.status} />
            </Stack>
          )}
        </SettingsSection>

        <SettingsSection title="My Languages">
          <Text size="sm" c="dimmed" mb="sm">
            Your preferred languages appear at the top of the language picker when creating songs.
          </Text>
          <LanguageSettings />
        </SettingsSection>

        <SettingsSection title={isAdmin ? 'Import & Export' : 'Export Songs'}>
          <Text size="sm" c="dimmed" mb="sm">
            Download all songs you can access as ChordPro (.cho) files in a zip.
            {isAdmin ? ' As an admin, you can also bulk import ChordPro files into the library.' : ''}
          </Text>
          <Stack gap="sm">
            <Group className="action-bar">
              {isAdmin && (
                <Button size="xs" onClick={openImport}>{t('admin.importSongs')}</Button>
              )}
              <Button size="xs" onClick={handleExport} disabled={exportAction.busy}>
                {exportAction.busy ? 'Exporting…' : 'Export Songs'}
              </Button>
            </Group>
            <StatusText status={exportStatus.status} />
          </Stack>
          <ImportModal opened={showImport} onClose={closeImport} />
        </SettingsSection>

        <SettingsSection title="OCR: API Key">
          <Text size="sm" c="dimmed" mb="sm">
            Smart OCR uses Google Gemini to extract chords from photos with higher accuracy. Get a free API key at{' '}
            <Anchor href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" inherit underline="always">aistudio.google.com/apikey</Anchor>
          </Text>
          <GeminiKeySettings />
        </SettingsSection>

        <SettingsSection title="OCR: Model & Prompt">
          <Text size="sm" c="dimmed" mb="sm">
            Choose which Gemini model to use for OCR and customize the extraction prompt. You can also change the model per-extraction in the OCR modal.
          </Text>
          <Stack gap="sm">
            <ModelSettings />
            <PromptSettings />
          </Stack>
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
  const { t } = useI18n();
  const setting = useSettingLoad(getLanguages);
  if (setting.state !== 'ready') {
    return <SettingLoadFeedback state={setting.state} retry={setting.retry} message={t('settings.languagesLoadError')} />;
  }
  const { data: languages, busy, save, feedback } = setting;
  const update = (next: string[]) => save(next, call => call('PUT', '/api/settings/languages', { languages: next }), 'Saved');

  return <Stack gap="sm">
    <Group gap="xs">
      {languages.map(code => (
        <Pill key={code} size="md" withRemoveButton onRemove={() => update(languages.filter(c => c !== code))}
          removeButtonProps={{ disabled: busy, 'aria-label': `Remove ${languageName(code)}`, 'aria-hidden': false, tabIndex: 0 }}>
          {languageName(code)}
        </Pill>
      ))}
      {languages.length === 0 && <Text size="sm" c="dimmed">No languages set</Text>}
    </Group>
    {languages.length < MAX_PREFERRED_LANGUAGES && (
      <Select searchable label="Add a language" placeholder="Search languages" value={null} disabled={busy}
        data={languageOptions(code => !languages.includes(code))}
        onChange={value => { if (value && !languages.includes(value)) void update([...languages, value]); }} />
    )}
    <StatusText status={feedback.status} />
  </Stack>;
}

function ModelSettings() {
  const { t } = useI18n();
  const setting = useSettingLoad(getOcrModels);
  if (setting.state !== 'ready') {
    return <SettingLoadFeedback state={setting.state} retry={setting.retry} message={t('settings.modelLoadError')} />;
  }
  const { data, busy, save, feedback } = setting;
  const update = (model: string) => save({ ...data, model }, call => call('PUT', '/api/settings/ocr-model', { model }), 'Default model saved');

  return <Box>
    <ModelSelect label="Model" models={data.models} value={data.model} disabled={busy} onChange={update} />
    <StatusText status={feedback.status} mt={4} />
  </Box>;
}

function PromptSettings() {
  const { t } = useI18n();
  const setting = useSettingLoad(getOcrPrompt);
  const [draft, setDraft] = useState<string>();
  if (setting.state !== 'ready') {
    return <SettingLoadFeedback state={setting.state} retry={setting.retry} message={t('settings.promptLoadError')} />;
  }
  const { data, busy, save, feedback } = setting;
  const value = draft ?? data.prompt ?? '';
  const edit = (text: string) => { feedback.clear(); setDraft(text); };

  async function update(prompt: string | null) {
    if (prompt !== null) {
      if (!prompt.trim()) return feedback.fail('Prompt cannot be empty');
      if (prompt.length > MAX_OCR_PROMPT) return feedback.fail(`Prompt must be under ${MAX_OCR_PROMPT} characters`);
    }
    const saved = await save({ ...data, prompt: prompt?.trim() ?? null },
      call => prompt === null ? call('DELETE', '/api/settings/ocr-prompt') : call('PUT', '/api/settings/ocr-prompt', { prompt }),
      prompt === null ? 'Reset to default prompt' : 'Custom prompt saved');
    if (saved) setDraft(undefined);
  }

  return <>
    <Box>
      <Textarea label="Prompt" value={value} disabled={busy} onChange={e => edit(e.target.value)}
        placeholder={data.defaultPrompt} rows={7} maxLength={MAX_OCR_PROMPT} resize="vertical"
        styles={{ input: { fontFamily: 'var(--font-mono)', fontSize: 12 } }} />
      <Text size="xs" c="dimmed" ta="right" mt={4}>{value.length} / {MAX_OCR_PROMPT}</Text>
    </Box>
    <Group className="action-bar" gap="xs">
      <Button size="xs" disabled={busy} onClick={() => update(value)}>Save Prompt</Button>
      {!value && (
        <Button size="xs" variant="default" disabled={busy} onClick={() => edit(data.defaultPrompt)}>Copy Default</Button>
      )}
      {data.prompt && (
        <Button color="red" size="xs" disabled={busy} onClick={() => update(null)}>Reset to Default</Button>
      )}
    </Group>
    <StatusText status={feedback.status} />
  </>;
}
