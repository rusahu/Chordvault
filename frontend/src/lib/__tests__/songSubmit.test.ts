import * as chordpro from '../../../../shared/chordpro.mjs';
import { createSongVersion, prepareSongForSave, requirePreparedSong } from '../songSubmit';
import { SONG_ERRORS } from '../../../../shared/song-errors.mjs';

const ok = '{title: T}\n{x_language: en}\n[C]Amazing [G]grace';

it('accepts a padded tempo with mixed-case metadata and rejects a nonnumeric suffix', () => {
  const chart = '  {Title: Grace}\n{artist: }\n{tempo: 090}\n{x_tags: Kids,kids}\n{x_language: en}\n[C]Grace';
  expect(prepareSongForSave(chart)).toHaveProperty('content');
  expect(prepareSongForSave(chart.replace('090', '90bpm'))).toEqual({ error: SONG_ERRORS.bpmRange });
});

it('rejects in order: title, length, bpm, chords, language', () => {
  expect(prepareSongForSave('[C]a')).toEqual({ error: SONG_ERRORS.titleRequired });
  expect(prepareSongForSave('{title: T}\n{x_language: en}\n' + 'a'.repeat(100001))).toEqual({ error: SONG_ERRORS.contentTooLarge });
  expect(prepareSongForSave('{title: T}\n{tempo: 120bpm}\n{x_language: en}\n[C]a')).toEqual({ error: SONG_ERRORS.bpmRange });
  expect(prepareSongForSave('{title: T}\n{x_language: en}\nno chords')).toEqual({ error: SONG_ERRORS.noChords });
  expect(prepareSongForSave('{title: T}\n[C]a')).toEqual({ error: SONG_ERRORS.languageRequired });
});

it('reports a missing title for empty content', () => {
  expect(prepareSongForSave('   ')).toEqual({ error: SONG_ERRORS.titleRequired });
});

it('rejects tempos the server would drop and accepts a padded whole number', () => {
  for (const bad of ['72.5', '90-100', '0', '400']) {
    expect(prepareSongForSave(`{title: T}\n{tempo: ${bad}}\n{x_language: en}\n[C]a`)).toEqual({ error: SONG_ERRORS.bpmRange });
  }
  expect('content' in prepareSongForSave('{title: T}\n{tempo:  120 }\n{x_language: en}\n[C]a')).toBe(true);
});

it('skips the language check when not required', () => {
  expect('content' in prepareSongForSave('{title: T}\n[C]a', { requireLanguage: false })).toBe(true);
});

it('converts to ChordPro and adds a key', () => {
  const r = prepareSongForSave(`  ${ok}  `);
  expect(r).toEqual({ content: expect.stringMatching(/^\{key: C\}\n\{title: T\}/), format: expect.any(String) });
});

it('converts chords over lyrics to inline ChordPro', () => {
  const r = prepareSongForSave('{title: T}\n{x_language: en}\nG       C\nAmazing grace');
  expect(r).toEqual({ content: expect.stringContaining('[G]Amazing'), format: expect.any(String) });
});

it('throws the save-check message, or returns the prepared song', () => {
  expect(() => requirePreparedSong('{title: T}\n{tempo: 120bpm}\n{x_language: en}\n[C]a')).toThrow(SONG_ERRORS.bpmRange);
  expect(() => requirePreparedSong('{title: T}\n[C]a', { requireLanguage: false })).not.toThrow();
  expect(requirePreparedSong(ok).content).toContain('{key: C}');
});

it('posts a version of the prepared song and returns its id and content', async () => {
  const call = vi.fn().mockResolvedValue({ id: 7 });
  const result = await createSongVersion(call, 3, '{title: T}\n[C]a', { requireLanguage: false });
  expect(call).toHaveBeenCalledWith('POST', '/api/songs/3/version', { content: result.content });
  expect(result).toEqual({ id: 7, content: expect.stringContaining('[C]a') });
});

it('does not post a version that fails the save checks', async () => {
  const call = vi.fn();
  await expect(createSongVersion(call, 3, '{title: T}\n[C]a')).rejects.toThrow(SONG_ERRORS.languageRequired);
  expect(call).not.toHaveBeenCalled();
});

it('only checks the title of oversized input', ({ onTestFinished }) => {
  const read = vi.spyOn(chordpro, 'readSongMetadata');
  onTestFinished(() => { read.mockRestore(); });
  const oversized = 'x'.repeat(100001);
  expect(prepareSongForSave(oversized)).toEqual({ error: SONG_ERRORS.titleRequired });
  expect(prepareSongForSave('{title: T}\n' + oversized)).toEqual({ error: SONG_ERRORS.contentTooLarge });
  expect(read).not.toHaveBeenCalled();
});
