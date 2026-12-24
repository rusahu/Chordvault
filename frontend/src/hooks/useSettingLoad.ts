import { useEffect, useState } from 'react';
import type { ApiCaller } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { useApi } from './useApi';
import { useBusyAction } from './useBusyAction';
import { useStatusMessage } from './useStatusMessage';

type Setting<T> = { state: 'loading' | 'error'; data?: T } | { state: 'ready'; data: T };

export function useSettingLoad<T>(load: (call: ApiCaller) => Promise<T>) {
  const call = useApi();
  const [setting, setSetting] = useState<Setting<T>>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const { busy, run, active } = useBusyAction();
  const feedback = useStatusMessage();

  useEffect(() => {
    let current = true;
    setSetting(previous => previous.state === 'loading' ? previous : { ...previous, state: 'loading' });
    load(call).then(data => {
      if (current) setSetting({ state: 'ready', data });
    }, () => {
      if (current) setSetting(previous => ({ ...previous, state: 'error' }));
    });
    return () => { current = false; };
  }, [load, call, attempt]);

  async function save(next: T, write: (call: ApiCaller) => Promise<unknown>, message: string) {
    if (setting.state !== 'ready') return false;
    const saved = await run(() => {
      feedback.clear();
      return write(call);
    }, error => { if (active.current) feedback.fail(errorMessage(error)); });
    if (!saved || !active.current) return false;
    setSetting({ state: 'ready', data: next });
    feedback.succeed(message);
    return true;
  }

  const retry = () => setAttempt(value => value + 1);
  function refresh(data: T) {
    setSetting({ state: 'loading', data });
    retry();
  }

  return { ...setting, retry, refresh, save, busy, feedback };
}
