import { Modal, Button, FileInput, Stack, Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import { useFocusReturn } from '@mantine/hooks';
import { useEffect, useState } from 'react';
import { useI18n } from '../context/I18nContext';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { useOffline } from '../context/OfflineContext';
import { notifyError } from '../lib/errors';
import { useStackedModalProps } from '../hooks/useStackedModalProps';
import { useActiveRef } from '../hooks/useActiveRef';
import { readFile } from '../lib/files';
import { importSongs, ApiError, type ImportResult } from '../lib/api';
import { fileToSong, chunkSongs } from '../lib/import';
import { IMPORT_ACCEPT, IMPORT_CONFIRM_FILE_COUNT, DEMO_MAX_IMPORT } from '../lib/constants';

interface ImportModalProps {
  opened: boolean;
  onClose: () => void;
}

interface Summary {
  imported: number;
  skipped: { filename: string }[];
  errors: { filename: string; error: string }[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function ImportModal({ opened, onClose }: ImportModalProps) {
  const { t } = useI18n();
  useFocusReturn({ opened });
  const [busy, setBusy] = useState(false);
  const stacked = useStackedModalProps({ locked: busy });
  useEffect(() => { if (!opened) setBusy(false); }, [opened]);
  const close = () => { if (!busy) onClose(); };
  return (
    <Modal opened={opened} onClose={close} title={t('import.title')} returnFocus={false} {...stacked} closeButtonProps={{ disabled: busy }}>
      {opened && <ImportContent busy={busy} setBusy={setBusy} onClose={close} />}
    </Modal>
  );
}

function ImportContent({ busy, setBusy, onClose }: Omit<ImportModalProps, 'opened'> & { busy: boolean; setBusy: (busy: boolean) => void }) {
  const { t, tReplace } = useI18n();
  const active = useActiveRef();
  const { user } = useAuth();
  const { demoMode } = useDemo();
  const { markLibraryChanged } = useOffline();
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState(0);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<Summary | null>(null);

  const handleFiles = (selected: File[]) => {
    let picked = selected;
    if (demoMode && picked.length > DEMO_MAX_IMPORT) picked = picked.slice(0, DEMO_MAX_IMPORT);
    setFiles(picked);
    setSummary(null);
  };

  async function postBatchWithRetry(songs: { content: string }[]): Promise<ImportResult> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await importSongs(songs, user?.sessionId as string);
      } catch (e) {
        if (e instanceof ApiError && e.status === 429 && attempt < 3) {
          await sleep(1500);
          if (!active.current) throw e;
          continue;
        }
        throw e;
      }
    }
  }

  const start = async (confirmed = false) => {
    if (busy || files.length === 0) return;
    if (!confirmed && !demoMode && files.length > IMPORT_CONFIRM_FILE_COUNT) {
      modals.openConfirmModal({ children: tReplace('import.confirm', { count: files.length }), labels: { confirm: t('import.start'), cancel: t('common.cancel') }, onConfirm: () => { void start(true); } });
      return;
    }

    setBusy(true);
    try {
      const texts = await Promise.all(files.map(readFile));
      if (!active.current) return;
      const songs = texts.map((t, i) => fileToSong(files[i].name, t));
      const batches = chunkSongs(songs);

      const agg: Summary = { imported: 0, skipped: [], errors: [] };
      let offset = 0;
      setTotal(songs.length);
      setProgress(0);

      for (const batch of batches) {
        const res = await postBatchWithRetry(batch);
        if (res.imported > 0) await markLibraryChanged({ kind: 'songs' });
        if (!active.current) return;
        agg.imported += res.imported;
        for (const s of res.skipped) agg.skipped.push({ filename: files[offset + s.index].name });
        for (const er of res.errors) agg.errors.push({ filename: files[offset + er.index].name, error: er.error });
        offset += batch.length;
        setProgress(offset);
      }
      setSummary(agg);
    } catch (e) {
      if (active.current) notifyError(e);
    } finally {
      if (active.current) setBusy(false);
    }
  };

  return (
    <Stack gap={12}>
      {!summary && (
        <>
          <FileInput
            label={t('import.select')}
            multiple
            value={files}
            onChange={handleFiles}
            accept={IMPORT_ACCEPT}
            disabled={busy}
            clearable
            clearButtonProps={{ 'aria-label': t('import.clear'), disabled: busy }}
            fileInputProps={{ 'aria-label': t('import.upload') }}
          />
          {demoMode && <Text c="dimmed" fz={13}>{tReplace('import.demo', { count: DEMO_MAX_IMPORT })}</Text>}
          {files.length > 0 && <Text c="dimmed" fz={13}>{tReplace('import.selected', { count: files.length })}</Text>}
          {busy && <Text c="dimmed" fz={13} role="status">{tReplace('import.progress', { progress, total })}</Text>}
          <Button data-testid="import-start" onClick={() => start()} loading={busy} disabled={busy || files.length === 0}>
            {busy ? t('import.busy') : t('import.start')}
          </Button>
        </>
      )}
      {summary && (
        <Stack gap={12} data-testid="import-summary">
          <Text>
            <strong>{summary.imported}</strong> {t('import.imported')} ·{' '}
            <strong>{summary.skipped.length}</strong> {t('import.duplicates')} ·{' '}
            <strong>{summary.errors.length}</strong> {t('import.errors')}
          </Text>
          {summary.errors.length > 0 && (
            <details>
              <summary>{tReplace('import.skipped', { count: summary.errors.length })}</summary>
              <ul>{summary.errors.map((er, i) => <li key={i}>{er.filename}: {er.error}</li>)}</ul>
            </details>
          )}
          <Button onClick={onClose}>{t('common.done')}</Button>
        </Stack>
      )}
    </Stack>
  );
}
