import { useCallback, useEffect, useState } from 'react';
import { fitChordSheet } from '../components/ChordSheet';
import { clampFontSize, resolveEffectivePreferences } from '../lib/displayPreferences';
import type { SetlistEntry } from '../types';
import { useFontScale } from './useFontScale';
import { useTwoCol } from './useTwoCol';

export function useSongDisplay(songId: number) {
  const { fontSize: savedFontSize, setFontSizeTo } = useFontScale();
  const { twoCol, toggleTwoCol, setTwoColTo } = useTwoCol();
  const [temporaryFont, setTemporaryFont] = useState<number | null>(null);
  const fontSize = temporaryFont ?? savedFontSize;
  useEffect(() => setTemporaryFont(null), [songId]);

  function saveFont(size: number) {
    setTemporaryFont(null);
    setFontSizeTo(size);
  }

  function onAutoFit() {
    const result = fitChordSheet(fontSize, twoCol);
    // A partial fit is temporary. PDF export still uses the saved size.
    if (result.needsScroll) setTemporaryFont(result.fontSize);
    else saveFont(result.fontSize);
    setTwoColTo(result.twoCol);
  }

  const controls = {
    fontSize, twoCol, onAutoFit,
    onTwoColToggle: toggleTwoCol,
    onFontChange: (delta: number) => saveFont(fontSize + delta),
    onReset: () => { saveFont(0); setTwoColTo(false); },
  };
  return { savedFontSize, controls };
}

export function useSetlistDisplay(entry: SetlistEntry | null, updateEntry: (changes: Partial<SetlistEntry>) => void) {
  const [nashville, setNashville] = useState(false);
  const [hideYt, setHideYt] = useState(false);
  const font = useFontScale();
  const columns = useTwoCol();
  const defaults = { nashville, hideYt, fontSize: font.fontSize, twoCol: columns.twoCol };
  const current = resolveEffectivePreferences(entry, defaults);

  // Null means inherit future changes to the setlist defaults.
  const fontOverride = (size: number) => size === defaults.fontSize ? null : size;
  const columnOverride = (twoCol: boolean) => twoCol === defaults.twoCol ? null : twoCol;
  const onNashvilleChange = useCallback((checked: boolean) => {
    if (entry) updateEntry({ _num: checked === nashville ? null : Number(checked) });
  }, [entry, updateEntry, nashville]);

  function onAutoFit() {
    const result = fitChordSheet(current.fontSize, current.twoCol);
    updateEntry({ _font: fontOverride(result.fontSize), _twoCol: columnOverride(result.twoCol) });
  }

  const overrides = { num: entry?._num != null, twoCol: entry?._twoCol != null, font: entry?._font != null };
  const controls = {
    fontSize: current.fontSize, twoCol: current.twoCol, nashville: current.nashville,
    overrides, canReset: overrides.font || overrides.twoCol, onNashvilleChange, onAutoFit,
    onTwoColToggle: () => updateEntry({ _twoCol: columnOverride(!current.twoCol) }),
    onFontChange: (delta: number) => updateEntry({ _font: fontOverride(clampFontSize(current.fontSize + delta)) }),
    onReset: () => updateEntry({ _font: null, _twoCol: null }),
  };
  const settings = {
    ...defaults, onNashvilleChange: setNashville, onHideYtChange: setHideYt,
    onTwoColChange: columns.setTwoColTo, onFontChange: font.changeFontSize,
    onFontReset: () => { font.resetFontSize(); if (entry) updateEntry({ _font: null }); },
  };
  return { controls, settings, hideYt: current.hideYt };
}
