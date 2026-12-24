import { fireEvent, render, screen } from '@testing-library/react';
import { SongCard } from '../SongCard';
import type { SongListItem } from '../../types';

vi.mock('../../context/I18nContext', () => ({
  useI18n: () => ({ t: (key: string) => ({ 'tag.worship': '敬拜', 'common.private': 'Private' } as Record<string, string>)[key] ?? key }),
}));

describe('SongCard', () => {
  it('labels tempo and keeps the edit action separate from opening the song', () => {
    const onClick = vi.fn(), onEdit = vi.fn();
    const song = { id: 1, title: 'Grace', artist: 'Newton', bpm: 88, key: 'D' } as SongListItem;
    const { rerender } = render(<SongCard song={song} isOwner onClick={onClick} onEdit={onEdit} />);
    expect(screen.getByText('88 bpm').closest('.song-card-meta')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'songView.edit Grace' }));
    expect(onEdit).toHaveBeenCalledOnce();
    expect(onClick).not.toHaveBeenCalled();
    rerender(<SongCard song={{ ...song, bpm: null }} onClick={onClick} />);
    expect(screen.queryByText(/bpm/)).toBeNull();
  });

  it('announces private songs as text, not only as a lock icon', () => {
    const song = { id: 1, title: 'Song', artist: 'Artist', visibility: 'private', language: 'en' } as SongListItem;
    render(<SongCard song={song} onClick={vi.fn()} />);
    expect(screen.getByText('Private')).toBeInTheDocument();
  });

  it('labels tags from the language file and keeps unknown tags as stored', () => {
    const song = { id: 2, title: 'Song', tags: 'worship,advent' } as SongListItem;
    render(<SongCard song={song} onClick={vi.fn()} />);
    expect(screen.getByText('敬拜')).toBeInTheDocument();
    expect(screen.getByText('advent')).toBeInTheDocument();
  });
});
