import { useLayoutEffect, useRef, useState } from 'react';
import { notifyError } from '../lib/errors';
import { useDraftReloadGuard, withReloadHeld } from './useReloadOnUpdate';

// A successful save leaves the editor. Keep it locked through that navigation.
export function useEditorSave(dirty: boolean) {
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  useDraftReloadGuard(dirty || saving);
  const saveAndLeave = async (save: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    try { await withReloadHeld(save); }
    catch (error) {
      if (!active.current) return;
      busy.current = false;
      setSaving(false);
      notifyError(error);
    }
  };
  return { saving, saveAndLeave, active };
}
