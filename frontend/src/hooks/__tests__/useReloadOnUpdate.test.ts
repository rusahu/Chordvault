import { act, renderHook } from '@testing-library/react';
import { useDraftReloadGuard, useReloadOnUpdate, withReloadHeld } from '../useReloadOnUpdate';

function stubServiceWorker(controller: object | null, active: object | null = controller) {
  const sw = Object.assign(new EventTarget(), { controller, getRegistration: () => Promise.resolve(active ? { active } : undefined) });
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { serviceWorker: sw }));
  return sw;
}

async function mount() {
  const hook = renderHook(() => useReloadOnUpdate());
  await Promise.resolve();
  return hook;
}

describe('useReloadOnUpdate', () => {
  const reload = vi.fn();

  beforeEach(() => {
    reload.mockClear();
    vi.stubGlobal('location', { ...location, reload });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('reloads when a new version takes over a tab that ran the old one', async () => {
    const sw = stubServiceWorker({});
    await mount();
    sw.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads a force-reloaded tab, which starts uncontrolled while an old version is installed', async () => {
    const sw = stubServiceWorker(null, {});
    await mount();
    sw.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('skips the first install taking control, but reloads for the next version', async () => {
    const sw = stubServiceWorker(null, null);
    await mount();
    sw.dispatchEvent(new Event('controllerchange'));
    expect(reload).not.toHaveBeenCalled();
    sw.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('keeps drafts through repeated updates and reloads once after the last draft closes', async () => {
    const sw = stubServiceWorker({});
    await mount();
    const draft = renderHook(({ dirty }) => useDraftReloadGuard(dirty), { initialProps: { dirty: true } });
    const other = renderHook(() => useDraftReloadGuard(true));
    sw.dispatchEvent(new Event('controllerchange'));
    sw.dispatchEvent(new Event('controllerchange'));
    expect(reload).not.toHaveBeenCalled();
    draft.rerender({ dirty: false });
    await act(async () => {});
    expect(reload).not.toHaveBeenCalled();
    other.unmount();
    await act(async () => {});
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('finishes a save even when its editor unmounts before the request settles', async () => {
    const sw = stubServiceWorker({});
    await mount();
    await act(async () => {
      await withReloadHeld(async () => {
        sw.dispatchEvent(new Event('controllerchange'));
        expect(reload).not.toHaveBeenCalled();
      });
    });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('stops listening once unmounted', async () => {
    const sw = stubServiceWorker({});
    (await mount()).unmount();
    sw.dispatchEvent(new Event('controllerchange'));
    expect(reload).not.toHaveBeenCalled();
  });
});
