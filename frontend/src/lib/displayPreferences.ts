import type { SetlistEntry, SetlistPreferences } from '../types';

export function clampFontSize(val: number): number {
  return Math.max(-3, Math.min(5, val));
}

export function fontScaleValue(offset: number): string | undefined {
  return offset ? String(1 + offset * 0.12) : undefined;
}

export function resolveEffectivePreferences(
  entry: SetlistEntry | null | undefined,
  global: SetlistPreferences
): SetlistPreferences {
  if (!entry) return global;
  return {
    nashville: entry._num != null ? !!entry._num : global.nashville,
    twoCol: entry._twoCol ?? global.twoCol,
    fontSize: entry._font ?? global.fontSize,
    hideYt: entry._hideYt != null ? entry._hideYt : global.hideYt,
  };
}
