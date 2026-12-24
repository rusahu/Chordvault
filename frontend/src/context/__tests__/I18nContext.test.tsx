import { render, renderHook, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { I18nProvider, useI18n } from '../I18nContext';

vi.unmock('../../context/I18nContext');

afterEach(() => vi.unstubAllGlobals());

it('fills placeholders with the literal value, since React already escapes text', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ 'x.remove': "Remove '{name}'?" }) })));
  const { result } = renderHook(() => useI18n(), { wrapper: ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider> });
  await waitFor(() => expect(result.current.loaded).toBe(true));
  expect(result.current.tReplace('x.remove', { name: 'praise & worship $&' })).toBe("Remove 'praise & worship $&'?");
});

it('shows the app only once the strings have loaded, so keys never flash', async () => {
  let respond: (value: unknown) => void = () => {};
  vi.stubGlobal('fetch', vi.fn(() => new Promise(resolve => { respond = resolve; })));
  const Label = () => <span>{useI18n().t('nav.browse')}</span>;
  render(<I18nProvider><Label /></I18nProvider>);
  expect(screen.queryByText('nav.browse')).toBeNull();
  respond({ ok: true, json: async () => ({ 'nav.browse': 'Songs' }) });
  expect(await screen.findByText('Songs')).toBeInTheDocument();
});

it('loads English without asking for an unshipped regional file', async () => {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US');
  const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ 'nav.browse': 'Songs' }) }));
  vi.stubGlobal('fetch', fetchMock);
  const { result } = renderHook(() => useI18n(), { wrapper: ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider> });
  await waitFor(() => expect(result.current.loaded).toBe(true));
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/locales/en.json');
});

it('uses bundled English when the locale request fails', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  const { result } = renderHook(() => useI18n(), { wrapper: I18nProvider });
  await waitFor(() => expect(result.current.t('common.cancel')).toBe('Cancel'));
});
