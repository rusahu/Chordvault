import { Alert, Button, Group, Loader, Stack, Switch, Text } from '@mantine/core';
import { formatTimestamp } from '../lib/format';
import { SettingsSection } from './SettingsSection';
import { useOffline } from '../context/OfflineContext';
import { useI18n } from '../context/I18nContext';

export function OfflineLibrarySettings() {
  const offline = useOffline();
  const { t } = useI18n();
  const { state, busy, enabled, error, shellError, shellReady, persisted } = offline;
  return <SettingsSection title={t('offline.title')}>
    <Stack gap="sm" mt="sm">
      <Switch label={t('offline.enable')} checked={enabled}
        onChange={event => { void (event.currentTarget.checked ? offline.enable() : offline.disable()); }} />
      <Text size="sm" c="dimmed">{t('offline.description')}</Text>
      {busy && <Group gap="xs" role="status"><Loader size="xs" /><Text size="sm">{t('offline.downloading')}</Text></Group>}
      {enabled && state?.revision && shellReady && <Text size="sm" role="status">
        {state.songCount} {t('offline.songs')} · {state.setlistCount} {t('offline.setlists')} · {t('offline.updated')} {formatTimestamp(state.downloadedAt!)}
      </Text>}
      {enabled && !shellReady && !busy && <Text size="sm" role="status">{t('offline.preparing')}</Text>}
      {shellError && <Alert color="red" role="alert">{shellError}</Alert>}
      {enabled && !state?.revision && shellReady && !busy && <Text size="sm">{t('offline.noDownload')}</Text>}
      {error && <Alert color="red" role="alert">{error}{state?.revision ? ` ${t('offline.previous')}` : ''}</Alert>}
      {enabled && persisted === false && <Alert color="yellow">
        {t('offline.notPersisted')}
        <Button size="xs" variant="default" mt="xs" display="block" onClick={() => { void offline.requestPersistence(); }}>{t('offline.retryPersist')}</Button>
      </Alert>}
      {enabled && <Button variant="default" disabled={busy || !offline.online} onClick={() => { void offline.refresh(true); }}>{t('offline.refresh')}</Button>}
    </Stack>
  </SettingsSection>;
}
