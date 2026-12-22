import { useCallback, useRef, useState } from 'react';
import { useActiveRef } from './useActiveRef';
import { notifyError } from '../lib/errors';

/** Runs one action at a time: a call while one is pending is ignored and returns false. */
export function useBusyAction({ lockOnSuccess = false } = {}) {
  const active = useActiveRef();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (action: () => Promise<unknown>, onError: (error: unknown) => void = notifyError) => {
    if (!active.current || pending.current) return false;
    pending.current = true;
    setBusy(true);
    let succeeded = false;
    try {
      await action();
      succeeded = true;
      return true;
    } catch (error) {
      onError(error);
      return false;
    } finally {
      if (!succeeded || !lockOnSuccess) {
        pending.current = false;
        if (active.current) setBusy(false);
      }
    }
  }, [active, lockOnSuccess]);
  return { busy, run, active };
}
