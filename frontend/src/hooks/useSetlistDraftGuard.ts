import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react';
import { modals } from '@mantine/modals';
import { useI18n } from '../context/I18nContext';

export type RequestLeave = (proceed: () => void) => void;

export function useSetlistDraftGuard(ref: Ref<RequestLeave> | undefined, blockHash: Ref<() => boolean> | undefined, dirty: boolean, saving: boolean) {
  const { t } = useI18n();
  const message = t('setlist.discardPrompt');
  const dialog = useRef<string | null>(null);

  useImperativeHandle(ref, () => proceed => {
    if (saving || dialog.current) return;
    if (!dirty) return proceed();
    dialog.current = modals.openConfirmModal({
      children: message,
      labels: { cancel: t('setlist.keepEditing'), confirm: t('setlist.discard') },
      confirmProps: { color: 'red' },
      onConfirm: proceed,
      onClose: () => { dialog.current = null; },
    });
  }, [dirty, saving, message, t]);

  useLayoutEffect(() => () => {
    if (dialog.current) modals.close(dialog.current);
  }, []);

  useImperativeHandle(blockHash, () => {
    const original = location.href;
    const state = history.state;
    const position = window.navigation?.currentEntry?.index;
    return () => {
      if ((!dirty && !saving) || location.href === original) return false;
      if (!saving && !dialog.current && window.confirm(message)) return false;
      // History has already moved. Restore the original entry without losing Forward.
      const current = window.navigation?.currentEntry?.index;
      if (position != null && current != null && position !== current) history.go(position - current);
      else if (state?.from === location.hash) history.forward();
      else history.pushState(state, '', original);
      return true;
    };
  }, [dirty, saving, message]);

  useLayoutEffect(() => {
    if (!dirty && !saving) return;
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', unload);
    return () => window.removeEventListener('beforeunload', unload);
  }, [dirty, saving]);
}
