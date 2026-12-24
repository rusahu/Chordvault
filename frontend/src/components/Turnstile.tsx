import { Box } from '@mantine/core';
import { useEffect, useRef } from 'react';

interface TurnstileApi {
  render: (element: HTMLElement, options: {
    sitekey: string;
    callback: (token: string) => void;
    'expired-callback': () => void;
    'error-callback': () => void;
  }) => string;
  remove: (id: string) => void;
}

interface Props {
  siteKey: string;
  onTokenChange: (token: string | null) => void;
}

function loadScript() {
  const existing = document.getElementById('cf-turnstile-script');
  if (existing) return existing;
  const script = document.createElement('script');
  script.id = 'cf-turnstile-script';
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.async = true;
  script.onerror = () => script.remove();
  return document.head.appendChild(script);
}

export function Turnstile({ siteKey, onTokenChange }: Props) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const browser = window as Window & { turnstile?: TurnstileApi };
    let active = true;
    let widget: string | undefined;
    const update = (token: string | null) => { if (active) onTokenChange(token); };
    const render = () => {
      if (!container.current || !browser.turnstile) return;
      widget = browser.turnstile.render(container.current, {
        sitekey: siteKey,
        callback: update,
        'expired-callback': () => update(null),
        'error-callback': () => update(null),
      });
    };
    const script = browser.turnstile ? null : loadScript();
    if (script) script.addEventListener('load', render, { once: true });
    else render();
    return () => {
      active = false;
      script?.removeEventListener('load', render);
      if (widget !== undefined) browser.turnstile?.remove(widget);
      onTokenChange(null);
    };
  }, [siteKey, onTokenChange]);

  return <Box ref={container} mt={8} />;
}
