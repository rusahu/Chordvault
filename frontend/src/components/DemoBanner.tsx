import { useI18n } from '../context/I18nContext';
import { Alert } from '@mantine/core';
import { useDemo } from '../context/DemoContext';
import { DEMO_ACCOUNT } from '../lib/constants';

export function DemoBanner() {
  const { t } = useI18n();
  const { demoMode } = useDemo();
  if (!demoMode) return null;

  return (
    <Alert bg="var(--surface2)" c="var(--text)" ta="center" py={6} px={16} fz={13} lh={1.4}>
      {t('demo.login')} <strong>{DEMO_ACCOUNT.username}</strong> / <strong>{DEMO_ACCOUNT.password}</strong> {t('demo.reset')}
    </Alert>
  );
}
