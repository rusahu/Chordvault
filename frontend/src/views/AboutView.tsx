import { useI18n } from '../context/I18nContext';
import { Button, Box, Stack, Title, Text, Group } from '@mantine/core';
import { BackButton } from '../components/BackButton';
import type { Navigate } from '../lib/routes';
interface AboutViewProps {
  navigate: Navigate;
}

export function AboutView({ navigate }: AboutViewProps) {
  const { t } = useI18n();
  return (
    <Box maw={600} mx="auto">
      <BackButton onClick={() => navigate('browse', {}, { leave: true })} mb="md">{t('songView.back')}</BackButton>
      <Title order={1} size={36} c="var(--cv-brand)" ta="center">{t('common.brandHeading')}</Title>
      <Text ta="center" c="dimmed" mb="xl">{t('hero.tagline')}</Text>

      <Stack gap="xs" mb="lg">
        <Title order={2} size="h4">{t('about.browse')}</Title>
        <Text c="dimmed" size="sm">{t('about.browseHelp')}</Text>
      </Stack>

      <Stack gap="xs" mb="lg">
        <Title order={2} size="h4">{t('about.transpose')}</Title>
        <Text c="dimmed" size="sm">{t('about.transposeHelp')}</Text>
      </Stack>

      <Stack gap="xs" mb="lg">
        <Title order={2} size="h4">{t('about.numbers')}</Title>
        <Text c="dimmed" size="sm">{t('about.numbersHelp')}</Text>
      </Stack>

      <Stack gap="xs" mb="lg">
        <Title order={2} size="h4">{t('nav.setlists')}</Title>
        <Text c="dimmed" size="sm">{t('about.setlistsHelp')}</Text>
      </Stack>

      <Stack gap="xs" mb="lg">
        <Title order={2} size="h4">{t('about.layout')}</Title>
        <Text c="dimmed" size="sm">{t('about.layoutHelp')}</Text>
      </Stack>

      <Stack gap="xs" mb="lg">
        <Title order={2} size="h4">{t('about.account')}</Title>
        <Text c="dimmed" size="sm">{t('about.accountHelp')}</Text>
      </Stack>

      <Group justify="center" mt="xl">
        <Button onClick={() => navigate('auth')}>{t('auth.signIn')}</Button>
      </Group>
    </Box>
  );
}
