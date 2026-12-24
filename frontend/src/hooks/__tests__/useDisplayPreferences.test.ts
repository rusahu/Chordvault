import { act, renderHook } from '@testing-library/react';
import { useSetlistDisplay, useSongDisplay } from '../useDisplayPreferences';
import { fitChordSheet } from '../../components/ChordSheet';
import { columnViewport } from '../../test/columnViewport';
import type { SetlistEntry } from '../../types';

vi.mock('../../components/ChordSheet', () => ({ fitChordSheet: vi.fn() }));
let resize: ReturnType<typeof columnViewport>;

beforeEach(() => {
  resize = columnViewport(768);
  localStorage.setItem('cv_fontsize', '2');
  vi.mocked(fitChordSheet).mockReturnValue({ fontSize: -3, twoCol: false, needsScroll: true });
});

it('keeps a partial fit local to one song and starts manual changes at the size on screen', () => {
  const { result, rerender } = renderHook(id => useSongDisplay(id), { initialProps: 1 });
  act(() => result.current.controls.onAutoFit());
  expect(result.current.controls.fontSize).toBe(-3);
  expect(result.current.savedFontSize).toBe(2);
  rerender(2);
  expect(result.current.controls.fontSize).toBe(2);
  act(() => result.current.controls.onAutoFit());
  act(() => result.current.controls.onFontChange(1));
  expect(result.current.savedFontSize).toBe(-2);
  expect(localStorage.getItem('cv_fontsize')).toBe('-2');
});

it('saves the font for a complete song fit', () => {
  vi.mocked(fitChordSheet).mockReturnValue({ fontSize: 1, twoCol: true });
  const { result } = renderHook(() => useSongDisplay(1));
  act(() => result.current.controls.onAutoFit());
  expect(result.current.savedFontSize).toBe(1);
  expect(localStorage.getItem('cv_fontsize')).toBe('1');
});

it('clears only the overrides that return to their defaults, including false and zero', () => {
  const update = vi.fn();
  const entry = { _font: 0, _twoCol: false, _num: 1 } as SetlistEntry;
  const { result } = renderHook(() => useSetlistDisplay(entry, update));
  const { controls } = result.current;
  expect(controls).toMatchObject({ fontSize: 0, twoCol: false, nashville: true });
  controls.onFontChange(2);
  expect(update).toHaveBeenLastCalledWith({ _font: null });
  controls.onTwoColToggle();
  expect(update).toHaveBeenLastCalledWith({ _twoCol: null });
  controls.onNashvilleChange(false);
  expect(update).toHaveBeenLastCalledWith({ _num: null });
  controls.onReset();
  expect(update).toHaveBeenLastCalledWith({ _font: null, _twoCol: null });
});

it('uses a single entry update for Fit and never writes the fitted size to the setlist defaults', () => {
  const update = vi.fn();
  const { result } = renderHook(() => useSetlistDisplay({ _font: -1 } as SetlistEntry, update));
  result.current.controls.onAutoFit();
  expect(update).toHaveBeenCalledExactlyOnceWith({ _font: -3, _twoCol: false });
  vi.mocked(fitChordSheet).mockReturnValue({ fontSize: 2, twoCol: true });
  result.current.controls.onAutoFit();
  expect(update).toHaveBeenLastCalledWith({ _font: null, _twoCol: null });
  expect(localStorage.getItem('cv_fontsize')).toBe('2');
});

it('keeps entry choices when defaults change and lets the next entry inherit them', () => {
  const update = vi.fn();
  const first = { _font: 0, _num: 0, _twoCol: false } as SetlistEntry;
  const { result, rerender } = renderHook(entry => useSetlistDisplay(entry, update), { initialProps: first });
  act(() => {
    result.current.settings.onFontChange(1);
    result.current.settings.onNashvilleChange(true);
  });
  expect(result.current.controls).toMatchObject({ fontSize: 0, nashville: false, twoCol: false });
  rerender({} as SetlistEntry);
  expect(result.current.controls).toMatchObject({ fontSize: 3, nashville: true, twoCol: true, canReset: false });
  result.current.controls.onFontChange(10);
  expect(update).toHaveBeenLastCalledWith({ _font: 5 });
  result.current.controls.onNashvilleChange(false);
  expect(update).toHaveBeenLastCalledWith({ _num: 0 });
});

it.each([true, false, null])('keeps a song column choice of %s through two narrow fits', choice => {
  resize(choice === true ? 640 : 768);
  const { result } = renderHook(() => useSongDisplay(1));
  if (choice != null) act(() => result.current.controls.onTwoColToggle());
  resize(639);
  expect(result.current.controls).toMatchObject({ canUseTwoCol: false, twoCol: false });
  act(() => result.current.controls.onAutoFit());
  act(() => result.current.controls.onAutoFit());
  expect(fitChordSheet).toHaveBeenLastCalledWith(-3, false, expect.any(Function));
  expect(result.current.savedFontSize).toBe(2);
  resize(768);
  expect(result.current.controls.twoCol).toBe(choice ?? true);
  resize(640);
  expect(result.current.controls.twoCol).toBe(choice ?? false);
});

it.each([true, false, null])('leaves entry columns %s untouched when fitting twice below 640px', _twoCol => {
  const update = vi.fn();
  const entry = { _twoCol } as SetlistEntry;
  const { result, rerender } = renderHook(row => useSetlistDisplay(row, update), { initialProps: entry });
  expect(result.current.controls.twoCol).toBe(_twoCol ?? true);
  act(() => result.current.settings.onTwoColChange(true));
  resize(639);
  expect(result.current.controls).toMatchObject({ canUseTwoCol: false, twoCol: false });
  expect(result.current.settings).toMatchObject({ canUseTwoCol: false, twoCol: false });
  result.current.controls.onAutoFit();
  rerender({ ...entry, ...update.mock.calls[0][0] });
  result.current.controls.onAutoFit();
  expect(update.mock.calls).toStrictEqual([[{ _font: -3 }], [{ _font: -3 }]]);
  expect(fitChordSheet).toHaveBeenLastCalledWith(-3, false, expect.any(Function));
  resize(640);
  expect(result.current.settings.twoCol).toBe(true);
  expect(result.current.controls.twoCol).toBe(_twoCol ?? true);
  rerender({} as SetlistEntry);
  expect(result.current.controls).toMatchObject({ twoCol: true, fontSize: 2 });
});

it('lets an explicit Reset clear a hidden wide-screen choice', () => {
  localStorage.setItem('cv_fontsize', '0');
  resize(640);
  const { result } = renderHook(() => useSongDisplay(1));
  act(() => result.current.controls.onTwoColToggle());
  resize(639);
  expect(result.current.controls.canReset).toBe(true);
  act(() => result.current.controls.onReset());
  resize(768);
  expect(result.current.controls).toMatchObject({ fontSize: 0, twoCol: false });
});
