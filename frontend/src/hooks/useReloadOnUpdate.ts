import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';

let holds = 0;
const listeners = new Set<() => void>();
const hasDraft = () => holds > 0;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

function holdReload() {
  holds++;
  listeners.forEach(listener => listener());
  return () => {
    holds--;
    listeners.forEach(listener => listener());
  };
}

export function useDraftReloadGuard(dirty: boolean) {
  useLayoutEffect(() => { if (dirty) return holdReload(); }, [dirty]);
}

// A blur save can still be running after navigation unmounts its editor.
export async function withReloadHeld<T>(save: () => Promise<T>) {
  const release = holdReload();
  try { return await save(); }
  finally { release(); }
}

export function useReloadOnUpdate() {
  const blocked = useSyncExternalStore(subscribe, hasDraft, hasDraft);
  useEffect(() => {
    const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
    if (!sw) return;
    let replacing = !!sw.controller;
    let pending = false;
    let reloading = false;
    const reloadIfReady = () => {
      if (!pending || hasDraft() || reloading) return;
      pending = false;
      reloading = true;
      location.reload();
    };
    // Let the navigation commit and Strict Mode reattach any remaining draft guards.
    const unsubscribe = subscribe(() => { if (pending && !hasDraft()) queueMicrotask(reloadIfReady); });
    void sw.getRegistration().then(r => { if (r?.active) replacing = true; }).catch(() => {});
    const onChange = () => {
      if (replacing) { pending = true; reloadIfReady(); }
      replacing = true;
    };
    sw.addEventListener('controllerchange', onChange);
    return () => {
      pending = false;
      unsubscribe();
      sw.removeEventListener('controllerchange', onChange);
    };
  }, []);
  return blocked;
}
