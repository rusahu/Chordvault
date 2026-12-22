import { useState, useRef, useEffect } from 'react';
import { useListState } from '@mantine/hooks';

const sameOrder = <T,>(a: T[], b: T[]) => a.length === b.length && a.every((item, i) => item === b[i]);

export function useDragReorder<T>(initialItems: T[], onSave: (items: T[]) => Promise<boolean>, disabled = false) {
  const [items, { setState: setItems, reorder }] = useListState(initialItems);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [canDrag, setCanDrag] = useState(false);
  const [movedTo, setMovedTo] = useState<number | null>(null);
  const drag = useRef<{ original: T[]; from: number; index: number } | null>(null);
  const suppressClick = useRef(false);
  const previous = useRef(initialItems);
  const previousMove = useRef(movedTo);

  useEffect(() => {
    if (!sameOrder(initialItems, previous.current) || (disabled && drag.current)) {
      // A local save can replace positional IDs in the same render that reports success.
      if (previousMove.current === movedTo) setMovedTo(null);
      suppressClick.current ||= !!drag.current;
      setItems(initialItems);
      drag.current = null;
      setDraggedIdx(null);
      setCanDrag(false);
    }
    previous.current = initialItems;
    previousMove.current = movedTo;
  }, [initialItems, setItems, disabled, movedTo]);

  // Drag end can precede the last React render. Commit from the starting order for every input.
  const save = async (original: T[], from: number, to: number) => {
    if (disabled || from === to || from < 0 || from >= original.length || to < 0 || to >= original.length) {
      if (draggedIdx !== null) setItems(original);
      return false;
    }
    const next = original.slice();
    const [entry] = next.splice(from, 1);
    next.splice(to, 0, entry);
    setItems(next);
    setMovedTo(null);
    const saved = await onSave(next);
    if (saved) setMovedTo(to);
    return saved;
  };

  const moveBy = (index: number, delta: -1 | 1) =>
    drag.current ? Promise.resolve(false) : save(items, index, index + delta);

  const start = (index: number) => {
    if (disabled) return;
    setMovedTo(null);
    drag.current = { original: items, from: index, index };
    setDraggedIdx(index);
  };

  const move = (to: number) => {
    const current = drag.current;
    if (!current || !Number.isInteger(to) || to < 0 || to >= items.length || to === current.index) return;
    suppressClick.current = true;
    reorder({ from: current.index, to });
    current.index = to;
    setDraggedIdx(to);
  };

  const end = () => {
    const current = drag.current;
    drag.current = null;
    setCanDrag(false);
    setDraggedIdx(null);
    if (current) void save(current.original, current.from, current.index);
  };

  const cancel = () => {
    suppressClick.current = true;
    if (drag.current) setItems(drag.current.original);
    drag.current = null;
    setDraggedIdx(null);
    setCanDrag(false);
  };

  const handleTouchMove = (event: React.TouchEvent) => {
    if (!drag.current) return;
    if (event.touches.length !== 1) return cancel();
    const touch = event.touches[0];
    const row = document.elementFromPoint(touch.clientX, touch.clientY)?.closest('[data-index]');
    if (row) move(Number(row.getAttribute('data-index')));
  };

  return {
    items, setItems, draggedIdx, moveBy,
    dragProps: (idx: number) => ({
      draggable: canDrag && !disabled,
      onDragStart: () => start(idx),
      onDragOver: (e: React.DragEvent) => { e.preventDefault(); move(idx); },
      onDrop: (event: React.DragEvent) => { event.preventDefault(); end(); },
      onDragEnd: () => { if (drag.current) cancel(); },
      'data-index': idx,
    }),
    handleProps: (idx: number) => ({
      index: idx, count: items.length, disabled, moved: movedTo === idx,
      onMove: (delta: -1 | 1) => moveBy(idx, delta),
      // A synthetic click after a drag must not open the menu. A new tap or keyboard click is independent.
      onPointerDown: () => { suppressClick.current = false; },
      onClickCapture: (event: React.MouseEvent) => {
        if (suppressClick.current && event.detail) {
          event.preventDefault();
          event.stopPropagation();
        }
      },
      onMouseDown: () => setCanDrag(true),
      onMouseUp: () => setCanDrag(false),
      onMouseLeave: () => setCanDrag(false),
      onTouchStart: (event: React.TouchEvent) => {
        if (event.touches.length === 1) start(idx);
        else cancel();
      },
      onTouchMove: handleTouchMove,
      onTouchEnd: end,
      onTouchCancel: cancel,
    }),
  };
}
