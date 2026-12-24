import { fireEvent, render, screen } from '@testing-library/react';
import { useModals } from '@mantine/modals';
import { locale as english } from '../../test/i18nMock';
import { AppModalsProvider } from '../AppModalsProvider';

const { locale } = vi.hoisted(() => ({ locale: {} as Record<string, string> }));
vi.mock('../../context/I18nContext', () => ({
  useI18n: () => ({ t: (key: string) => locale[key] || english[key] }),
}));
afterEach(() => { for (const key of Object.keys(locale)) delete locale[key]; });

function Opener() {
  const modals = useModals();
  return <button onClick={() => modals.openConfirmModal({ children: 'Sure?' })}>Open</button>;
}

it('gives confirm dialogs translated default labels', async () => {
  Object.assign(locale, { 'common.confirm': 'Konfirmasi', 'common.cancel': 'Batal' });
  render(<AppModalsProvider><Opener /></AppModalsProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Open' }));
  expect(await screen.findByRole('button', { name: 'Konfirmasi' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Batal' })).toBeInTheDocument();
});

it('uses the English locale by default', async () => {
  render(<AppModalsProvider><Opener /></AppModalsProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Open' }));
  expect(await screen.findByRole('button', { name: 'Confirm' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
});
