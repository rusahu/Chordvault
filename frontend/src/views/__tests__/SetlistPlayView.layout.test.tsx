import { fireEvent, render, screen } from '@testing-library/react';
import { Mock } from 'vitest';
import { columnViewport } from '../../test/columnViewport';
import { SetlistPlayView } from '../SetlistPlayView';
import { useSetlistPlayer } from '../../hooks/useSetlistPlayer';

vi.mock('../../hooks/useSetlistPlayer', () => ({ useSetlistPlayer: vi.fn() }));
vi.mock('../../hooks/useApi', () => ({ useApi: () => vi.fn() }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 1 } }) }));
vi.mock('../../context/I18nContext', () => import('../../test/i18nMock'));
vi.mock('../../components/CodeMirrorEditor', () => import('../../test/codeMirrorMock'));
vi.mock('../../lib/notifications', () => ({ showStatusNotification: vi.fn() }));
vi.mock('../../hooks/useSwipe', () => ({ useSwipe: vi.fn() }));
vi.mock('../../hooks/useKeyboardShortcuts', () => ({ useKeyboardShortcuts: vi.fn() }));

const widths = { phone: 390, tablet: 768, desktop: 1024 };
let resize: ReturnType<typeof columnViewport>;
const LONG = '奇異恩典 Amazing Grace (中英雙語版 bilingual arrangement)';

beforeEach(() => {
  resize = columnViewport(widths.tablet);
  (useSetlistPlayer as Mock).mockReturnValue({
    setlist: { id: 1, user_id: 1, name: 'Sunday worship', entries: [] },
    entry: { entry_id: 1, song_id: 42, title: LONG, content: '{key: G}\n[G]Amazing grace' },
    index: 0, total: 4, prev: vi.fn(), next: vi.fn(), exit: vi.fn(),
    updateEntry: vi.fn(), isModified: false, saveOnline: vi.fn(), saveLocal: vi.fn(),
  });
});

describe('playback layouts', () => {
  it('masks the entry override on a phone and restores it after rotation', async () => {
    const player = (useSetlistPlayer as Mock)();
    (useSetlistPlayer as Mock).mockReturnValue({ ...player, entry: { ...player.entry, _twoCol: true } });
    resize(640);
    const { container } = render(<SetlistPlayView setlistId={1} navigate={vi.fn()} />);
    const sheet = container.querySelector('.chord-sheet-wrap');
    const toggle = () => screen.queryByRole('button', { name: 'Multi-column layout', pressed: true });
    expect(toggle()).toBeEnabled();
    expect(sheet).toHaveClass('two-col');
    resize(639);
    expect(sheet).not.toHaveClass('two-col');
    expect(toggle()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Setlist defaults' }));
    expect(await screen.findByRole('switch', { name: 'Multi-column layout' })).toBeDisabled();
    resize(1024);
    expect(toggle()).toBeEnabled();
    expect(sheet).toHaveClass('two-col');
  });

  it('phone: dock with prev and next, no columns toggle, swipe-proof', () => {
    resize(widths.phone);
    const { container } = render(<SetlistPlayView setlistId={1} navigate={vi.fn()} />);
    const dock = container.querySelector('.playback-dock')!;
    expect(dock).toHaveAttribute('data-no-swipe');
    expect(screen.getByRole('button', { name: 'Previous Song' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next Song' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Multi-column layout' })).toBeNull();
  });

  it('very narrow phone: Fit keeps its name but shows only the icon', () => {
    resize(360);
    render(<SetlistPlayView setlistId={1} navigate={vi.fn()} />);
    const fit = screen.getByRole('button', { name: 'Fit' });
    expect(fit).not.toHaveTextContent('Fit');
    const key = screen.getByTestId('key-display');
    expect(key.querySelector('.mantine-VisuallyHidden-root')).toHaveTextContent('Key');
    expect(key).toHaveTextContent(/^Key\s*\S/);
  });

  it('tablet: dock includes the columns toggle', () => {
    resize(widths.tablet);
    const { container } = render(<SetlistPlayView setlistId={1} navigate={vi.fn()} />);
    expect(container.querySelector('.playback-dock')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Multi-column layout' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Setlist defaults' })).toBeInTheDocument();
  });

  it('desktop: no dock, toolbar sits in the top bar', () => {
    resize(widths.desktop);
    const { container } = render(<SetlistPlayView setlistId={1} navigate={vi.fn()} />);
    expect(container.querySelector('.playback-dock')).toBeNull();
    expect(container.querySelector('.playback-topbar [role="group"][aria-label="Display"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Export PDF' })).toBeInTheDocument();
  });

  it.each(['phone', 'tablet', 'desktop'] as const)('%s: the owner can select either editor and keep a draft across rotation', async (initial) => {
    resize(widths[initial]);
    const navigate = vi.fn();
    render(<SetlistPlayView setlistId={1} navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: initial === 'desktop' ? 'Edit song' : 'More display options' }));
    expect(await screen.findByRole('menuitem', { name: 'Edit library song' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit this setlist entry' }));
    fireEvent.change(screen.getByLabelText('Setlist chord sheet'), { target: { value: '[C]New draft' } });
    const rotated = initial === 'desktop' ? 'tablet' : 'desktop';
    resize(widths[rotated]);
    expect(screen.getByLabelText('Setlist chord sheet')).toHaveValue('[C]New draft');
    fireEvent.click(screen.getByRole('button', { name: rotated === 'desktop' ? 'Edit song' : 'More display options' }));
    expect(await screen.findByRole('menuitem', { name: 'Edit library song' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Edit this setlist entry' })).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('desktop: the viewer pencil opens the library editor directly', () => {
    resize(widths.desktop);
    const player = (useSetlistPlayer as Mock)();
    (useSetlistPlayer as Mock).mockReturnValue({ ...player, setlist: { ...player.setlist, user_id: 2 } });
    const navigate = vi.fn();
    render(<SetlistPlayView setlistId={1} navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit library song' }));
    expect(navigate).toHaveBeenCalledExactlyOnceWith('song-edit', { id: '42', back: 'setlist-play', setlist: '1', entry: '1' });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('desktop: shows the tempo and YouTube link in the top bar', () => {
    resize(widths.desktop);
    (useSetlistPlayer as Mock).mockReturnValue({
      setlist: { id: 1, user_id: 1, name: 'Sunday worship', entries: [] },
      entry: { entry_id: 1, song_id: 42, title: 'It Is Well', content: '{key: C}\n[C]When peace', bpm: 72, youtube_url: 'https://youtube.com/watch?v=abc' },
      index: 0, total: 4, prev: vi.fn(), next: vi.fn(), exit: vi.fn(),
      updateEntry: vi.fn(), isModified: false, saveOnline: vi.fn(), saveLocal: vi.fn(),
    });
    render(<SetlistPlayView setlistId={1} navigate={vi.fn()} />);
    expect(screen.getByText('72 bpm')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Watch on YouTube' })).toHaveAttribute('href', 'https://youtube.com/watch?v=abc');
  });

  it.each(['desktop', 'tablet', 'phone'] as const)('%s: a swipe on the top bar cannot change songs', (l) => {
    resize(widths[l]);
    const { container } = render(<SetlistPlayView setlistId={1} navigate={vi.fn()} />);
    expect(container.querySelector('.playback-topbar')).toHaveAttribute('data-no-swipe');
  });

  it('phone: a per-song number notation override shows on the dock and in the More menu', async () => {
    resize(widths.phone);
    const player = (useSetlistPlayer as Mock)();
    (useSetlistPlayer as Mock).mockReturnValue({ ...player, entry: { ...player.entry, _num: 1 } });
    render(<SetlistPlayView setlistId={1} navigate={vi.fn()} />);
    expect(screen.getByRole('group', { name: 'Key and notation' })).toHaveAttribute('data-overridden', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'More display options' }));
    expect(await screen.findByRole('menuitem', { name: 'Number notation, on' })).toBeInTheDocument();
  });

  it('tablet: Reset stays off until this song has its own text size or columns', async () => {
    resize(widths.tablet);
    render(<SetlistPlayView setlistId={1} navigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'More display options' }));
    expect(await screen.findByRole('menuitem', { name: 'Reset text size and columns' })).toHaveAttribute('data-disabled', 'true');
  });

  it('shows the full title and position without truncating', () => {
    render(<SetlistPlayView setlistId={1} navigate={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(LONG);
    expect(screen.getByText('1 of 4, Sunday worship')).toBeInTheDocument();
  });

  it('keeps the exit hook the smoke test uses', () => {
    const { container } = render(<SetlistPlayView setlistId={1} navigate={vi.fn()} />);
    expect(container.querySelector('button.btn-exit')).not.toBeNull();
  });
});
