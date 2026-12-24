import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useForm } from '@mantine/form';
import { shallowEqual } from '@mantine/hooks';
import { useI18n } from '../context/I18nContext';
import { VISIBILITY } from '../lib/constants';
import { errorMessage } from '../lib/errors';
import { setlistNameError } from '../lib/setlistName';
import type { Setlist } from '../types';
import { useActiveRef } from './useActiveRef';
import { withReloadHeld } from './useReloadOnUpdate';
import type { useSetlistStore } from './useSetlistStore';
import { useStatusMessage } from './useStatusMessage';
import { useWriteLock } from './useWriteLock';

function setlistMetadata({ name, visibility, event_date }: { name: string; visibility: boolean; event_date: string }) {
  return { name: name.trim(), visibility: visibility ? VISIBILITY.PUBLIC : VISIBILITY.PRIVATE, event_date };
}

interface SaveOptions {
  setlist: Setlist | null;
  setSetlist: Dispatch<SetStateAction<Setlist | null>>;
  persist: ReturnType<typeof useSetlistStore>['saveMeta'];
  isEditable: boolean;
}

export function useSetlistMetadataSave({ setlist, setSetlist, persist, isEditable }: SaveOptions) {
  const { t } = useI18n();
  const active = useActiveRef();
  const isWriteLocked = useWriteLock();
  const nameInput = useRef<HTMLInputElement>(null);
  const { status, succeed, fail, clear } = useStatusMessage();
  const metadata = useForm({
    initialValues: { name: '', visibility: false, event_date: '' },
    validate: { name: value => setlistNameError(value, t) },
    validateInputOnChange: ['name'],
    onValuesChange: clear,
  });
  const { getValues: getMetadata } = metadata;
  const queued = useRef<ReturnType<typeof setlistMetadata> | null>(null);
  const saves = useRef<Promise<ReturnType<typeof setlistMetadata> | null>>(Promise.resolve(null));
  const [pendingSaves, setPendingSaves] = useState(0);
  const lastLeave = useRef(0);
  const hasChanges = (values: typeof metadata.values) => !!setlist && (values.name !== setlist.name ||
    (!setlist.isLocal && (values.visibility !== (setlist.visibility === VISIBILITY.PUBLIC) ||
      values.event_date !== (setlist.event_date || ''))));
  const dirty = hasChanges(metadata.values);

  const saveMeta = () => {
    if (isWriteLocked() || !setlist || metadata.validateField('name').hasError) return;
    const values = getMetadata();
    if (!queued.current && !hasChanges(values)) return;
    const meta = setlistMetadata(values);
    if (queued.current && shallowEqual(queued.current, meta)) return;
    // Blur, date and visibility saves must reach the server in the order the user made them.
    queued.current = meta;
    clear();
    setPendingSaves(count => count + 1);
    const previous = saves.current;
    saves.current = withReloadHeld(async () => {
      await previous;
      const latest = () => active.current && queued.current === meta && shallowEqual(meta, setlistMetadata(getMetadata()));
      try {
        await persist(String(setlist.id), meta);
        if (active.current) setSetlist(prev => prev?.id === setlist.id ? { ...prev, ...(setlist.isLocal ? { name: meta.name } : meta) } : prev);
        if (latest()) {
          if (getMetadata().name !== meta.name && document.activeElement !== nameInput.current) {
            metadata.setFieldValue('name', meta.name);
          }
          succeed(t('setlist.saved'));
        }
        return meta;
      } catch (e) {
        if (latest()) fail(errorMessage(e, t('setlist.saveFailed')));
        return null;
      } finally {
        if (queued.current === meta) queued.current = null;
        if (active.current) setPendingSaves(count => count - 1);
      }
    });
  };

  const afterSave = (leave: (sl: Setlist) => void) => {
    if (!setlist) return;
    if (isEditable && metadata.validateField('name').hasError) {
      nameInput.current?.focus();
      return;
    }
    if (!dirty && !pendingSaves) { leave(setlist); return; }
    if (status?.error || !isEditable || isWriteLocked()) return;
    saveMeta();
    const request = ++lastLeave.current;
    const saving = saves.current;
    void withReloadHeld(async () => {
      const saved = await saving;
      if (!active.current || request !== lastLeave.current) return;
      if (saving !== saves.current || !saved || !shallowEqual(saved, setlistMetadata(getMetadata()))) return;
      leave({ ...setlist, ...saved });
    });
  };

  return { metadata, nameInput, status, saveMeta, afterSave, saving: pendingSaves > 0, dirty };
}
