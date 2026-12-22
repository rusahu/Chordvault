import { useEffect, useRef } from 'react';
import { ActionIcon, Menu, VisuallyHidden } from '@mantine/core';
import { IconArrowDown, IconArrowUp, IconGripVertical } from '@tabler/icons-react';
import { useI18n } from '../context/I18nContext';
import type { useDragReorder } from '../hooks/useDragReorder';

export type ReorderHandleProps = ReturnType<ReturnType<typeof useDragReorder>['handleProps']>;

export function ReorderHandle({ name, index, count, moved, disabled, onMove, ...events }: ReorderHandleProps & { name: string }) {
  const { t, tReplace } = useI18n();
  const grip = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Mantine may return focus to the old position after a local move.
    const focused = document.activeElement;
    if (moved && (focused === document.body || focused?.matches('.setlist-drag-handle'))) grip.current?.focus();
  }, [moved]);

  return (
    <>
      <Menu position="bottom-start" transitionProps={{ duration: 0 }}>
        <Menu.Target>
          <ActionIcon
            ref={grip}
            className="setlist-drag-handle"
            size="input-xs"
            variant="subtle"
            aria-label={`${t('reorder.move')} ${name} (${index + 1})`}
            title={t('admin.dragToReorder')}
            disabled={disabled || count < 2}
            {...events}
          >
            <IconGripVertical size={20} aria-hidden />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item disabled={disabled || index === 0} leftSection={<IconArrowUp size={16} />} onClick={() => onMove(-1)}>{t('reorder.up')}</Menu.Item>
          <Menu.Item disabled={disabled || index === count - 1} leftSection={<IconArrowDown size={16} />} onClick={() => onMove(1)}>{t('reorder.down')}</Menu.Item>
        </Menu.Dropdown>
      </Menu>
      <VisuallyHidden role="status">{moved && tReplace('reorder.moved', { name, position: index + 1, count })}</VisuallyHidden>
    </>
  );
}
