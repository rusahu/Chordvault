import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AuthView } from '../AuthView';
const { api, login } = vi.hoisted(() => ({ api: vi.fn(), login: vi.fn() }));
vi.mock('../../lib/api', () => ({ api }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ login }) }));
vi.mock('../../context/I18nContext', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
beforeEach(() => { vi.clearAllMocks(); api.mockImplementation((method: string) => method === 'GET' ? Promise.resolve({ allowRegistration: true }) : new Promise(() => {})); });
it('keeps one sign-in request pending and blocks repeated submits', async () => {
  render(<AuthView navigate={vi.fn()} />);
  await waitFor(() => expect(api).toHaveBeenCalledWith('GET', '/api/auth/config'));
  fireEvent.change(screen.getByLabelText('auth.username'), { target: { value: 'preview' } });
  fireEvent.change(screen.getByLabelText('auth.password'), { target: { value: 'password' } });
  const button = document.querySelector('#auth-submit')!;
  fireEvent.click(button); fireEvent.click(button);
  expect(api.mock.calls.filter(call => call[0] === 'POST')).toHaveLength(1);
  expect(button).toBeDisabled();
});
it('shows backend failure and allows a subsequent attempt', async () => {
  api.mockImplementation((method: string) => method === 'GET' ? Promise.resolve({ allowRegistration: true }) : Promise.reject(new Error('Denied')));
  render(<AuthView navigate={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('auth.username'), { target: { value: 'preview' } });
  fireEvent.change(screen.getByLabelText('auth.password'), { target: { value: 'password' } });
  fireEvent.click(document.querySelector('#auth-submit')!);
  expect(await screen.findByRole('alert')).toHaveTextContent('Denied');
  expect(document.querySelector('#auth-submit')).not.toBeDisabled();
});

it('keeps invite redemption distinct when registration is closed', async () => {
  api.mockImplementation((method: string) => method === 'GET'
    ? Promise.resolve({ allowRegistration: false, invitesEnabled: true })
    : Promise.resolve({ sessionId: 'local-test-token' }));
  const navigate = vi.fn();
  render(<AuthView navigate={navigate} />);
  fireEvent.click(await screen.findByRole('button', { name: 'auth.haveInvite' }));
  const invite = screen.getByLabelText('auth.inviteCode');
  expect(invite).toHaveFocus();
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'preview@example.com' } });
  fireEvent.change(invite, { target: { value: 'local-invite' } });
  fireEvent.change(screen.getByLabelText('auth.username'), { target: { value: 'preview' } });
  fireEvent.change(screen.getByLabelText('auth.password'), { target: { value: 'password' } });
  fireEvent.click(document.querySelector('#auth-submit')!);
  await waitFor(() => expect(navigate).toHaveBeenCalledWith('browse', {}, { leave: true }));
  expect(api).toHaveBeenCalledWith('POST', '/api/auth/redeem-invite', {
    code: 'local-invite', username: 'preview', email: 'preview@example.com', password: 'password', turnstile_token: null,
  });
});

it('prefills the demo account in demo mode', async () => {
  api.mockImplementation((method: string) => method === 'GET' ? Promise.resolve({ allowRegistration: false, demoMode: true }) : new Promise(() => {}));
  render(<AuthView navigate={vi.fn()} />);
  await waitFor(() => expect(screen.getByLabelText('auth.username')).toHaveValue('demo'));
  expect(screen.getByLabelText('auth.password')).toHaveValue('demopass123');
});

it('asks for the invite code under its field and sends nothing without it', async () => {
  api.mockImplementation((method: string) => method === 'GET' ? Promise.resolve({ allowRegistration: false, invitesEnabled: true }) : Promise.resolve({}));
  render(<AuthView navigate={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'auth.haveInvite' }));
  fireEvent.change(screen.getByLabelText('auth.username'), { target: { value: 'preview' } });
  fireEvent.change(screen.getByLabelText('auth.password'), { target: { value: 'password' } });
  fireEvent.click(document.querySelector('#auth-submit')!);
  await waitFor(() => expect(screen.getByLabelText('auth.inviteCode')).toHaveAttribute('aria-invalid', 'true'));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(api.mock.calls.filter(call => call[0] === 'POST')).toHaveLength(0);
});

it('signs in without an invite code', async () => {
  render(<AuthView navigate={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('auth.username'), { target: { value: 'preview' } });
  fireEvent.change(screen.getByLabelText('auth.password'), { target: { value: 'password' } });
  fireEvent.click(document.querySelector('#auth-submit')!);
  await waitFor(() => expect(api).toHaveBeenCalledWith('POST', '/api/auth/login', { username: 'preview', password: 'password' }));
});

it('waits for an explicit Google link before entering the existing account', async () => {
  api.mockResolvedValueOnce({ allowRegistration: false, googleEnabled: true, passwordEnabled: true })
    .mockResolvedValueOnce({ enrollment: true, username: 'Singer', google: true });
  const navigate = vi.fn();
  render(<AuthView navigate={navigate} />);
  const google = await screen.findByRole('button', { name: 'Continue with Google' });
  expect(screen.getByText(/First time linking Google/)).toBeInTheDocument();
  const submit = screen.getByRole('button', { name: 'auth.signIn' });
  expect(submit.compareDocumentPosition(google) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.change(screen.getByLabelText('auth.username'), { target: { value: 'Singer' } });
  fireEvent.change(screen.getByLabelText('auth.password'), { target: { value: 'password' } });
  fireEvent.click(document.querySelector('#auth-submit')!);
  expect(await screen.findByRole('button', { name: 'Link Google' })).toBeInTheDocument();
  expect(login).not.toHaveBeenCalled();
  expect(navigate).not.toHaveBeenCalled();
});

it('hides password sign-in when only Google is enabled', async () => {
  api.mockResolvedValueOnce({ passwordEnabled: false, googleEnabled: true, allowRegistration: false });
  render(<AuthView navigate={vi.fn()} />);
  await screen.findByRole('button', { name: 'Continue with Google' });
  expect(screen.queryByLabelText('auth.password')).toBeNull();
  expect(document.querySelector('#auth-submit')).toBeNull();
});

it('explains an unlinked Google account without suggesting cancellation or registration', async () => {
  history.replaceState(null, '', '/?signin=unlinked#auth');
  api.mockResolvedValueOnce({ passwordEnabled: true, googleEnabled: true, allowRegistration: false });
  render(<AuthView navigate={vi.fn()} />);
  await screen.findByRole('button', { name: 'Continue with Google' });
  const alert = screen.getByRole('alert');
  expect(alert).toHaveTextContent(/not linked/i);
  expect(alert).toHaveTextContent(/username and password/i);
  expect(alert).toHaveTextContent(/Link Google/);
  expect(alert).not.toHaveTextContent(/cancelled/i);
  expect(location.search).toBe('');
  history.replaceState(null, '', '/');
});

it('handles a cancelled Google sign-in without logging in', async () => {
  history.replaceState(null, '', '/?signin=cancelled#auth');
  render(<AuthView navigate={vi.fn()} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Google sign-in was cancelled.');
  expect(login).not.toHaveBeenCalled();
  expect(location.search).toBe('');
  history.replaceState(null, '', '/');
});

it('resumes the pending MCP authorization exactly once after Google sign-in', async () => {
  history.replaceState(null, '', '/?signin=google#auth');
  sessionStorage.setItem('cv_mcp_login', 'client_id=practice');
  api.mockImplementation(async (_, path) => {
    if (path === '/api/auth/session') return { sessionId: 'session' };
    if (path === '/api/auth/oauth2/continue') return { url: '#consent' };
    return { googleEnabled: true };
  });
  const navigate = vi.fn();
  render(<AuthView navigate={navigate} />);
  await waitFor(() => expect(location.hash).toBe('#consent'));
  expect(login).toHaveBeenCalledTimes(1);
  expect(api.mock.calls.filter(([method]) => method === 'POST')).toEqual([
    ['POST', '/api/auth/oauth2/continue', { oauth_query: 'client_id=practice' }, 'session'],
  ]);
  expect(sessionStorage.getItem('cv_mcp_login')).toBeNull();
  expect(navigate).not.toHaveBeenCalled();
  history.replaceState(null, '', '/');
});

it.each(['password', 'Google'])('gets a fresh challenge after failed %s registration', async method => {
  const renderWidget = vi.fn().mockReturnValue('widget');
  const remove = vi.fn();
  api.mockResolvedValueOnce({ allowRegistration: true, googleEnabled: true, turnstileSiteKey: 'site' })
    .mockRejectedValueOnce(new Error('Name taken'));
  const view = render(<AuthView navigate={vi.fn()} />);
  await screen.findByRole('button', { name: 'Continue with Google' });
  expect(document.querySelector('#cf-turnstile-script')).toBeNull();
  fireEvent.click(screen.getByRole('tab', { name: 'auth.register' }));
  const script = document.querySelector('#cf-turnstile-script')!;
  vi.stubGlobal('turnstile', { render: renderWidget, remove });
  try {
    fireEvent.load(script);
    act(() => renderWidget.mock.calls[0][1].callback('challenge-1'));
    fireEvent.change(screen.getByLabelText('auth.username'), { target: { value: 'Singer' } });
    fireEvent.change(screen.getByLabelText('auth.password'), { target: { value: 'password' } });
    const submit = screen.getByRole('button', { name: method === 'Google' ? 'Continue with Google' : 'auth.createAccount' });
    fireEvent.click(submit);
    await screen.findByText('Name taken');
    expect(remove).toHaveBeenCalledWith('widget');
    expect(renderWidget).toHaveBeenCalledTimes(2);
    act(() => renderWidget.mock.calls[1][1].callback('challenge-2'));
    fireEvent.click(submit);
    expect(api.mock.calls.filter(([verb]) => verb === 'POST').map(([, , body]) => body.turnstile_token))
      .toEqual(['challenge-1', 'challenge-2']);
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
    script.remove();
  }
});
