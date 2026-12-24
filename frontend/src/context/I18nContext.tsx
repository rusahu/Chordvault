import { createContext, useContext, type ReactNode } from 'react';
import { t, tReplace } from '../lib/i18n';

const english = { t, tReplace };
const I18nContext = createContext<typeof english | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  return <I18nContext.Provider value={english}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
