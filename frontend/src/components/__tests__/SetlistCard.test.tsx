import { render, screen, fireEvent } from '@testing-library/react';
import en from '../../../../public/locales/en.json';
import { SetlistCard } from '../SetlistCard';

const t = (key: string) => (en as Record<string, string>)[key] ?? key;
vi.mock('../../context/I18nContext', () => ({ useI18n: () => ({ t }) }));

it.each([
  { event_date: '2026-10-18', updated_at: '2026-10-15 23:30:00', suffix: ` · Event ${new Date(2026, 9, 18).toLocaleDateString()}` },
  { event_date: null, updated_at: '2026-10-15 23:30:00', suffix: ` · Updated ${new Date('2026-10-15T23:30:00Z').toLocaleDateString()}` },
  { event_date: null, updated_at: undefined, suffix: '' },
])('shows owner, song count and date metadata "$suffix"', ({ event_date, updated_at, suffix }) => {
  render(<SetlistCard setlist={{ id: 1, name: 'Sunday', visibility: 'public', event_date, updated_at, song_count: 1, username: 'amy' }} onClick={vi.fn()} showUsername />);
  expect(screen.getByText(`@amy · 1 song${suffix}`)).toBeInTheDocument();
});

it('pluralizes and offers Play only for a non-empty setlist', () => {
  const onClick = vi.fn(), onPlay = vi.fn();
  const { rerender } = render(<SetlistCard setlist={{ id: 1, name: 'A', visibility: 'private', event_date: null, song_count: 2 }} onClick={onClick} onPlay={onPlay} />);
  expect(screen.getByText('2 songs')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Play setlist A' }));
  expect(onPlay).toHaveBeenCalledOnce();
  expect(onClick).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'A' }));
  expect(onClick).toHaveBeenCalledOnce();
  expect(onPlay).toHaveBeenCalledOnce();
  rerender(<SetlistCard setlist={{ id: 1, name: 'A', visibility: 'private', event_date: null, song_count: 0 }} onClick={onClick} onPlay={onPlay} />);
  expect(screen.queryByRole('button', { name: /Play setlist/ })).toBeNull();
});
