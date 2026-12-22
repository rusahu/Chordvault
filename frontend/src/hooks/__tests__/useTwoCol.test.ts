import { act, renderHook } from '@testing-library/react';
import { columnViewport } from '../../test/columnViewport';
import { useTwoCol } from '../useTwoCol';

it('allows columns from 640px but defaults to them only from 768px', () => {
  const resize = columnViewport(639);
  const { result } = renderHook(() => useTwoCol());
  for (const width of [639, 640, 767, 768, 1023, 1024, 767, 639]) {
    resize(width);
    expect(result.current).toMatchObject({ canUseTwoCol: width >= 640, twoCol: width >= 768 });
  }
});

it('keeps a manual choice across rotation and resets on remount', () => {
  const resize = columnViewport(768);
  const { result, unmount } = renderHook(() => useTwoCol());
  act(() => result.current.toggleTwoCol());
  resize(639);
  resize(768);
  expect(result.current.twoCol).toBe(false);
  unmount();
  expect(renderHook(() => useTwoCol()).result.current.twoCol).toBe(true);
});
