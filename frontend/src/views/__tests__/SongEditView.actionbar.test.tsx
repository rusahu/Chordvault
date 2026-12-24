import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { mockApiCall, mockToast, serveEditorSong } from '../../test/songEditMocks';
import { SongEditView } from '../SongEditView';

vi.mock('../../components/CodeMirrorEditor', async () => {
  const { useEffect } = await import('react');
  const { CodeMirrorEditor: TextEditor } = await import('../../test/codeMirrorMock');
  return {
    CodeMirrorEditor({ onViewReady, ...props }: React.ComponentProps<typeof TextEditor> & { onViewReady: (view: unknown) => void }) {
      useEffect(() => {
        onViewReady({
          focus: () => screen.getByTestId('editor').focus(),
          state: { selection: { main: { head: 3 } } },
          dispatch: vi.fn(),
        });
      }, [onViewReady]);
      return <TextEditor {...props} />;
    },
  };
});

const SONG = { id: 5, user_id: 1, title: 'It Is Well', artist: 'Horatio Spafford', content: '{title: It Is Well}\n{key: C}\n[C]When peace', visibility: 'public', bpm: null, youtube_url: null, tags: '', language: 'en' };

async function renderEditor(songId?: number) {
  await act(async () => { render(<SongEditView songId={songId} navigate={vi.fn()} />); });
}

describe('SongEditView action bar', () => {
  beforeEach(() => { vi.clearAllMocks(); serveEditorSong(); });

  it('new song: Save only, unsaved once something is typed', async () => {
    await renderEditor();
    expect(screen.getByRole('heading', { level: 1, name: 'New song' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
    expect(screen.queryByRole('button', { name: /import from image or pdf/i })).toBeNull();
    expect(mockApiCall.mock.calls.map(([, path]) => path)).not.toContain('/api/settings/gemini-key');
    expect(screen.queryByText('Jump to chart')).toBeNull();
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    fireEvent.change(screen.getByTestId('editor'), { target: { value: '[G]Amazing grace' } });
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
  });

  it('waits for the existing song before offering Jump to chart', async () => {
    mockApiCall.mockReturnValue(new Promise(() => {}));
    await renderEditor(5);
    expect(screen.queryByText('Jump to chart')).toBeNull();
  });

  it.each(['Edit', 'Preview'])('jumps from %s to the same chart without replacing the draft', async tab => {
    serveEditorSong(SONG);
    await renderEditor(5);
    const editor = screen.getByTestId('editor');
    expect(editor).not.toHaveFocus();
    fireEvent.change(editor, { target: { value: '[G]My draft' } });
    if (tab === 'Preview') fireEvent.click(screen.getByRole('tab', { name: 'Preview', hidden: true }));
    const jump = screen.getByText('Jump to chart').closest('button')!;
    expect(jump.closest('header')).toBeNull();
    fireEvent.click(jump);
    expect(screen.getByTestId('editor')).toBe(editor);
    expect(editor).toBeVisible();
    expect(editor).toHaveFocus();
    expect(editor).toHaveValue('[G]My draft');
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
  });

  it('own song: loads clean, the bar menu offers Save as new version and Delete', async () => {
    serveEditorSong(SONG);
    await renderEditor(5);
    expect(screen.getByRole('textbox', { name: 'Song chord chart' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Edit song' })).toBeInTheDocument());
    await waitFor(() => expect((screen.getByTestId('editor') as HTMLTextAreaElement).value).toContain('It Is Well'));
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(await screen.findByRole('menuitem', { name: 'Save as new version' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Delete song' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete song' })).toBeNull();
  });

  it.each([true, false])('ignores late save results after leaving (success %s)', async success => {
    serveEditorSong(SONG);
    const navigate = vi.fn();
    const { unmount } = render(<SongEditView songId={5} navigate={navigate} />);
    await waitFor(() => expect((screen.getByTestId('editor') as HTMLTextAreaElement).value).toContain('It Is Well'));
    let finish!: () => void;
    mockApiCall.mockReturnValueOnce(new Promise<void>((resolve, reject) => {
      finish = () => success ? resolve() : reject(new Error('Save failed'));
    }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(mockApiCall).toHaveBeenCalledWith('PUT', '/api/songs/5', expect.anything());
    expect(screen.getByText('Jump to chart').closest('[inert]')).not.toBeNull();
    unmount();
    await act(async () => finish());
    expect(navigate).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('song stored with Windows line endings: editor gets plain newlines, so it opens clean', async () => {
    serveEditorSong({ ...SONG, content: SONG.content.replace(/\n/g, '\r\n') + '\r\n{x_language: en}' });
    await renderEditor(5);
    await waitFor(() => expect((screen.getByTestId('editor') as HTMLTextAreaElement).value).toContain('It Is Well'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mockApiCall).toHaveBeenCalledWith('PUT', '/api/songs/5', expect.anything()));
    const body = mockApiCall.mock.calls.find((c) => c[0] === 'PUT')![2] as { content: string };
    expect(body.content).not.toContain('\r');
  });

  it("someone else's song: one primary Save as my version, no menu, no Delete", async () => {
    serveEditorSong({ ...SONG, user_id: 2 });
    await renderEditor(5);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Create version' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Save as my version' })).toHaveAttribute('data-variant', 'filled');
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete song' })).toBeNull();
  });
});

describe('SongEditView opened from a setlist', () => {
  const returnTo = { view: 'setlist-play', params: { id: '7', index: '2' } };
  const navigate = vi.fn();

  beforeEach(async () => {
    vi.clearAllMocks();
    serveEditorSong({ ...SONG, content: SONG.content + '\n{x_language: en}' });
    await act(async () => { render(<SongEditView songId={5} returnTo={returnTo} navigate={navigate} />); });
    await waitFor(() => expect((screen.getByTestId('editor') as HTMLTextAreaElement).value).toContain('It Is Well'));
  });

  it('save goes back to the setlist instead of the song page', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('setlist-play', { id: '7', index: '2' }, { leave: true }));
    expect(navigate).not.toHaveBeenCalledWith('song-view', expect.anything());
  });

  it('leaving goes back to the setlist', () => {
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(navigate).toHaveBeenCalledWith('setlist-play', { id: '7', index: '2' }, { leave: true });
  });
});

it('connects tabs to persistent panels and preserves editor content when switching', async () => {
  await renderEditor();
  const edit = screen.getByRole('tab', { name: 'Edit', hidden: true });
  const preview = screen.getByRole('tab', { name: 'Preview', hidden: true });
  const panel = document.getElementById(edit.getAttribute('aria-controls')!);
  expect(panel).not.toBeNull();
  expect(panel).toHaveAttribute('aria-labelledby', edit.id);
  const editor = screen.getByTestId('editor');
  fireEvent.change(editor, { target: { value: '[C]恩典 Grace' } });
  fireEvent.click(preview);
  expect(preview).toHaveAttribute('aria-selected', 'true');
  expect(document.getElementById(preview.getAttribute('aria-controls')!)).toHaveAttribute('aria-labelledby', preview.id);
  expect(editor).not.toBeVisible();
  fireEvent.click(edit);
  expect(screen.getByTestId('editor')).toBe(editor);
  expect(editor).toHaveValue('[C]恩典 Grace');
  expect(editor).toBeVisible();
});
