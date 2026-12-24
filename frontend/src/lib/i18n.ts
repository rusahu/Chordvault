import english from '../../../public/locales/en.json';

export type Locale = Record<string, string>;
export const locale: Locale = english;

export function createTranslator(strings: Locale) {
  const t = (key: string) => strings[key] || locale[key] || key;
  const tReplace = (key: string, values: Record<string, string | number>) =>
    t(key).replace(/\{(\w+)\}/g, (token, name) => Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : token);
  return { t, tReplace };
}

export const { t, tReplace } = createTranslator(locale);
