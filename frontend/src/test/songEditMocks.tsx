export const mockApiCall = vi.fn();
export const mockToast = vi.fn();

const user = { id: 1, username: 'testuser', role: 'owner', sessionId: 'fake' };
const auth = { user, isAdmin: true, login: vi.fn(), logout: vi.fn() };

vi.mock('../components/EditorPreview', () => ({ EditorPreview: () => <div data-testid="preview" /> }));
vi.mock('../hooks/useApi', () => ({ useApi: () => mockApiCall }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../lib/notifications', () => ({ showStatusNotification: mockToast }));

export function serveEditorSong<T extends { id: number }>(song?: T) {
  mockApiCall.mockImplementation(async (_method: string, path: string) => {
    if (path === '/api/settings/languages') return { languages: [] };
    if (song && path === `/api/songs/${song.id}`) return song;
    return {};
  });
}
