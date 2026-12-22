import { useBusyAction } from './useBusyAction';
import { notifyError } from '../lib/errors';
import { useDraftReloadGuard, withReloadHeld } from './useReloadOnUpdate';

// A successful save leaves the editor. Keep it locked through that navigation.
export function useEditorSave(dirty: boolean) {
  const { busy: saving, run, active } = useBusyAction({ lockOnSuccess: true });
  useDraftReloadGuard(dirty || saving);

  function saveAndLeave<T>(save: () => Promise<T>, onSaved: (result: T) => void) {
    return run(() => withReloadHeld(async () => {
      const result = await save();
      if (active.current) onSaved(result);
    }), error => { if (active.current) notifyError(error); });
  }

  return { saving, saveAndLeave, active };
}
