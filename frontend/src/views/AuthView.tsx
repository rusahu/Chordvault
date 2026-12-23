import { Anchor, Box, Center, Divider, Paper, Text, Tabs, Button, PasswordInput, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useBusyAction } from '../hooks/useBusyAction';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { DEMO_ACCOUNT } from '../lib/constants';
import type { AuthConfig, AuthResponse, User } from '../types';
import type { Navigate } from '../lib/routes';

interface AuthViewProps {
  navigate: Navigate;
}

export function AuthView({ navigate }: AuthViewProps) {
  const { login } = useAuth();
  const { t } = useI18n();
  const [tab, setTab] = useState<'login' | 'register' | 'invite'>('login');
  const [enrolling, setEnrolling] = useState(false);
  const [email, setEmail] = useState('');
  const form = useForm({ initialValues: { username: '', password: '', inviteCode: '' }, validate: { username: value => value ? null : t('auth.fillAllFields'), password: value => value ? null : t('auth.fillAllFields'), inviteCode: value => tab !== 'invite' || value ? null : t('auth.fillAllFields') } });
  const { username, password, inviteCode } = form.values;
  const { setValues } = form;
  const { busy: submitting, run } = useBusyAction();
  const [error, setError] = useState('');
  const [unlinked, setUnlinked] = useState(false);
  const [config, setConfig] = useState<AuthConfig>({ allowRegistration: true, invitesEnabled: false, turnstileSiteKey: null, demoMode: false });
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const userRef = useRef<HTMLInputElement>(null);
  const inviteRef = useRef<HTMLInputElement>(null);
  const turnstileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api<AuthConfig>('GET', '/api/auth/config').then((cfg) => {
      setConfig(cfg);
      if (cfg.demoMode) setValues(DEMO_ACCOUNT);
    }).catch(() => {});
  }, [setValues]);

  useEffect(() => {
    if (tab === 'invite' && inviteRef.current) inviteRef.current.focus();
    else if (userRef.current) userRef.current.focus();
  }, [tab]);

  useEffect(() => {
    const siteKey = config.turnstileSiteKey;
    if (!siteKey || tab === 'login') return;
    setTurnstileToken(null);

    const scriptId = 'cf-turnstile-script';
    const renderWidget = () => {
      const w = window as unknown as { turnstile?: { render: (el: HTMLElement, opts: { sitekey: string; callback: (token: string) => void }) => void } };
      if (turnstileRef.current && w.turnstile) {
        while (turnstileRef.current.firstChild) turnstileRef.current.removeChild(turnstileRef.current.firstChild);
        w.turnstile.render(turnstileRef.current, {
          sitekey: siteKey,
          callback: (token: string) => setTurnstileToken(token),
        });
      }
    };

    if (document.getElementById(scriptId)) {
      renderWidget();
      return;
    }
    const script = document.createElement('script');
    script.id = scriptId;
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = renderWidget;
    document.head.appendChild(script);
  }, [config.turnstileSiteKey, tab]);

  const complete = useCallback(async (account: User) => {
    const oauth_query = location.pathname === '/login' ? location.search.slice(1) : sessionStorage.getItem('cv_mcp_login');
    sessionStorage.removeItem('cv_mcp_login');
    login(account);
    if (oauth_query) {
      const { url } = await api<{ url: string }>('POST', '/api/auth/oauth2/continue', { oauth_query }, account.sessionId);
      location.replace(url);
    } else navigate('browse', {}, { leave: true });
  }, [login, navigate]);

  useEffect(() => {
    const status = new URLSearchParams(location.search).get('signin');
    if (!status) return;
    history.replaceState(null, '', location.pathname + location.hash);
    if (status === 'unlinked') {
      setUnlinked(true);
      return;
    }
    if (status !== 'google') {
      setError(status === 'cancelled' ? 'Google sign-in was cancelled.' : 'Could not complete Google sign-in. Please try again.');
      return;
    }
    void api<User>('GET', '/api/auth/session').then(complete).catch(e => setError(errorMessage(e)));
  }, [complete]);

  const startGoogle = () => run(async () => {
    setError('');
    setUnlinked(false);
    const intent = enrolling ? 'enroll' : tab === 'login' ? 'login' : 'register';
    const body = intent === 'register'
      ? { intent, username, code: tab === 'invite' ? inviteCode : undefined, turnstile_token: turnstileToken }
      : { intent };
    const { url } = await api<{ url: string }>('POST', '/api/auth/google', body);
    if (location.pathname === '/login') sessionStorage.setItem('cv_mcp_login', location.search.slice(1));
    else sessionStorage.removeItem('cv_mcp_login');
    location.assign(url);
  }, e => setError(errorMessage(e)));

  const submit = () => run(async () => {
    setError('');
    setUnlinked(false);
    if (config.passwordEnabled === false || (enrolling && config.googleEnabled)) return;
    if (enrolling) {
      const account = await api<User>('POST', '/api/auth/enroll', { email, password });
      return complete(account);
    }
    const effectiveTab = !config.allowRegistration ? 'login' : tab;
    const endpoint = tab === 'invite' ? '/api/auth/redeem-invite' : effectiveTab === 'login' ? '/api/auth/login' : '/api/auth/register';
    const body = tab === 'invite' ? { code: inviteCode, username, email, password, turnstile_token: turnstileToken }
      : effectiveTab === 'login' ? { username, password } : { username, email, password, turnstile_token: turnstileToken };
    const data = await api<AuthResponse>('POST', endpoint, body);
    if ('enrollment' in data) {
      setEnrolling(true);
      return;
    }
    return complete(data);
  }, (e) => setError(errorMessage(e)));

  const passwords = config.passwordEnabled !== false;
  const dualLogin = !enrolling && tab === 'login' && passwords && config.googleEnabled;
  const showTabs = !enrolling && config.allowRegistration;
  const showPasswordForm = passwords && !(enrolling && config.googleEnabled);
  const showInviteLink = !enrolling && !config.allowRegistration && config.invitesEnabled && tab !== 'invite';

  return (
    <Center mih="calc(100vh - 56px)">
      <Paper component="form" w="100%" maw={400} py={{ base: 24, xs: 44 }} px={{ base: 24, xs: 40 }} radius={14} bg="var(--ui-modal-bg)" withBorder onSubmit={(event) => form.onSubmit(submit)(event)}>
        <Text fz={36} fw={700} c="var(--cv-brand)" ta="center" mb={6}>{t('auth.logo')}</Text>
        <Text fz={13} c="dimmed" ta="center" mb={28}>{t('auth.tagline')}</Text>
        {showTabs && (
          <Tabs value={tab === 'login' ? 'login' : 'register'} onChange={(value) => setTab(value === 'login' ? 'login' : 'register')} mb={24}>
            <Tabs.List grow><Tabs.Tab value="login">{t('auth.signIn')}</Tabs.Tab><Tabs.Tab value="register">{t('auth.register')}</Tabs.Tab></Tabs.List>
          </Tabs>
        )}
        {tab === 'invite' && (
          <TextInput mb={14} label={<>{t('auth.inviteCode')}</>} type="text" ref={inviteRef} {...form.getInputProps('inviteCode')} placeholder={t('auth.inviteCodePlaceholder')} autoComplete="off" />
        )}
        {unlinked && tab === 'login' && <Text size="sm" role="alert" c="red" mb="md">
          This Google account is not linked. {passwords
            ? 'Sign in with your ChordVault username and password first, then choose Link Google.'
            : 'Try the Google account you linked to ChordVault or contact the library owner.'}
        </Text>}
        {dualLogin && !unlinked && <Box mb="md">
          <Text size="sm" fw={600}>First time linking Google?</Text>
          <Text size="sm">Sign in with your ChordVault username and password below. Then choose <strong>Link Google</strong>.</Text>
        </Box>}
        {enrolling && <Text size="sm" mb="md">
          {config.googleEnabled ? 'Choose the Google account you want to use for future sign-ins.' : 'Add an email to finish upgrading your account.'}
          {' '}Your songs, setlists and settings will stay with {username}. Your public name will be {username} until you change it in Settings.
        </Text>}
        {!enrolling && (passwords || tab !== 'login') && <TextInput mb={14} label={<>{t('auth.username')}</>} type="text" ref={userRef} id="auth-user" {...form.getInputProps('username')} placeholder={t('auth.usernamePlaceholder')} autoComplete="username" />}
        {showPasswordForm && (tab !== 'login' || enrolling) && <TextInput mb={14} label="Email" type="email" value={email} onChange={e => setEmail(e.currentTarget.value)} autoComplete="email" />}
        {showPasswordForm && !enrolling && <PasswordInput mb={14} label={<>{t('auth.password')}</>} {...form.getInputProps('password')} placeholder="••••••••" autoComplete={tab === 'login' ? 'current-password' : 'new-password'} />}
        {config.turnstileSiteKey && tab !== 'login' && <Box ref={turnstileRef} mt={8} />}
        {showPasswordForm && <Button fullWidth id="auth-submit" mt={8} type="submit" loading={submitting} disabled={submitting}>
          {enrolling ? 'Finish upgrade' : tab === 'invite' ? t('auth.createAccount') : (tab === 'login' || !showTabs ? t('auth.signIn') : t('auth.createAccount'))}
        </Button>}
        {dualLogin && <Divider label="Already linked?" my="md" />}
        {config.googleEnabled && <Button fullWidth variant={showPasswordForm ? 'default' : 'filled'} mt={dualLogin ? 0 : 8} type="button" loading={submitting} onClick={startGoogle}>
          {enrolling ? 'Link Google' : 'Continue with Google'}
        </Button>}
        {enrolling && <Button fullWidth variant="subtle" mt="xs" onClick={() => { setEnrolling(false); form.reset(); setError(''); }}>Back to sign in</Button>}
        {showInviteLink && (
          <Button variant="default" fullWidth mt={10} onClick={() => setTab('invite')}>{t('auth.haveInvite')}</Button>
        )}
        {tab === 'invite' && (
          <Box ta="center" mt={12}>
            <Anchor href="#" onClick={(e) => { e.preventDefault(); setTab('login'); }} fz={13} c="dimmed" underline="never">{t('auth.backToLogin')}</Anchor>
          </Box>
        )}
        {error && <Text role="alert" c="red.6" fz={13} mt={12} ta="center">{error}</Text>}
      </Paper>
    </Center>
  );
}
