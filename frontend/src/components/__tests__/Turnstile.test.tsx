import { fireEvent, render } from '@testing-library/react';
import { Turnstile } from '../Turnstile';

afterEach(() => {
  vi.unstubAllGlobals();
  document.getElementById('cf-turnstile-script')?.remove();
});

it('shares a pending script across mounts and ignores callbacks after cleanup', () => {
  const change = vi.fn();
  const first = render(<Turnstile siteKey="site" onTokenChange={change} />);
  const script = document.getElementById('cf-turnstile-script')!;
  first.unmount();
  const second = render(<Turnstile siteKey="site" onTokenChange={change} />);
  expect(document.getElementById('cf-turnstile-script')).toBe(script);
  const widget = { render: vi.fn().mockReturnValue('id'), remove: vi.fn() };
  vi.stubGlobal('turnstile', widget);
  fireEvent.load(script);
  expect(widget.render).toHaveBeenCalledTimes(1);
  const options = widget.render.mock.calls[0][1];
  for (const event of ['expired-callback', 'error-callback']) {
    options.callback('token');
    expect(change).toHaveBeenLastCalledWith('token');
    options[event]();
    expect(change).toHaveBeenLastCalledWith(null);
  }
  second.unmount();
  expect(widget.remove).toHaveBeenCalledWith('id');
  options.callback('late');
  expect(change).toHaveBeenLastCalledWith(null);
});

it('can load the script again after a network failure', () => {
  const widget = render(<Turnstile siteKey="site" onTokenChange={vi.fn()} />);
  const failed = document.getElementById('cf-turnstile-script')!;
  fireEvent.error(failed);
  widget.unmount();
  render(<Turnstile siteKey="site" onTokenChange={vi.fn()} />);
  expect(document.getElementById('cf-turnstile-script')).toBeInTheDocument();
  expect(document.getElementById('cf-turnstile-script')).not.toBe(failed);
});
