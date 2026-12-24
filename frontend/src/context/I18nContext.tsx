import { createTranslator, locale as english, type Locale } from '../lib/i18n';
import { createContext, useContext, useState, useEffect, useMemo, type ReactNode } from 'react';

type I18nContextValue = ReturnType<typeof createTranslator> & { loaded: boolean };

const I18nContext = createContext<I18nContextValue | null>(null);
const SHIPPED_LOCALES = ['en'];

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(english);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const lang = navigator.language || 'en';
    const short = lang.split('-')[0];
    // Only shipped files are precached; asking for any other blocks start until the network fails.
    const candidates = [...new Set([lang, short, 'en'])].filter(code => SHIPPED_LOCALES.includes(code));

    (async () => {
      for (const candidate of candidates) {
        try {
          const res = await fetch(`/locales/${candidate}.json`);
          if (res.ok) {
            const data = await res.json();
            if (Object.keys(data).length > 0) {
              setLocale(data);
              setLoaded(true);
              return;
            }
          }
        } catch { /* try next */ }
      }
      setLoaded(true);
    })();
  }, []);

  const value = useMemo(() => ({ ...createTranslator(locale), loaded }), [locale, loaded]);

  // Wait for the strings (precached offline) so raw keys never flash on screen.
  return <I18nContext.Provider value={value}>{loaded ? children : null}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
