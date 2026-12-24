import { render, renderHook, screen } from '@testing-library/react';
import { I18nProvider, useI18n } from '../I18nContext';

vi.unmock('../../context/I18nContext');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each(['en-US', 'fr-FR'])('renders English immediately without a locale request for %s', language => {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(language);
  const fetchMock = vi.fn(() => new Promise(() => {}));
  vi.stubGlobal('fetch', fetchMock);
  const Label = () => <span>{useI18n().t('nav.browse')}</span>;

  render(<I18nProvider><Label /></I18nProvider>);

  expect(screen.getByText('Songs')).toBeInTheDocument();
  expect(screen.queryByText('nav.browse')).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('inserts placeholder values literally, since React already escapes text', () => {
  const { result } = renderHook(() => useI18n(), { wrapper: I18nProvider });
  expect(result.current.tReplace('admin.removeTag', { name: 'praise & worship $&' })).toBe('Remove praise & worship $&');
});
