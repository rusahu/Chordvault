import { useI18n } from '../context/I18nContext';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import type { User } from '../types';

interface GoogleRequest {
  tab: 'login' | 'register' | 'invite';
  enrolling: boolean;
  username: string;
  inviteCode: string;
  turnstileToken: string | null;
}

export function useGoogleSignIn(complete: (account: User) => Promise<void>, setError: (message: string) => void) {
  const { t } = useI18n();
  const [unlinked, setUnlinked] = useState(false);

  useEffect(() => {
    const status = new URLSearchParams(location.search).get('signin');
    if (!status) return;
    history.replaceState(null, '', location.pathname + location.hash);
    if (status === 'unlinked') {
      setUnlinked(true);
      return;
    }
    if (status !== 'google') {
      setError(status === 'cancelled' ? t('auth.googleCancelled') : t('auth.googleFailed'));
      return;
    }
    void api<User>('GET', '/api/auth/session').then(complete).catch(e => setError(errorMessage(e)));
  }, [complete, setError, t]);

  async function startGoogle({ tab, enrolling, username, inviteCode, turnstileToken }: GoogleRequest) {
    const intent = enrolling ? 'enroll' : tab === 'login' ? 'login' : 'register';
    const body = intent === 'register'
      ? { intent, username, code: tab === 'invite' ? inviteCode : undefined, turnstile_token: turnstileToken }
      : { intent };
    const { url } = await api<{ url: string }>('POST', '/api/auth/google', body);
    if (location.pathname === '/login') sessionStorage.setItem('cv_mcp_login', location.search.slice(1));
    else sessionStorage.removeItem('cv_mcp_login');
    location.assign(url);
  }

  return { startGoogle, unlinked, clearUnlinked: () => setUnlinked(false) };
}
