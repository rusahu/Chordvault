import english from '../../../public/locales/en.json';

export const locale: Record<string, string> = english;

export const t = (key: string) => locale[key] || key;

export function tReplace(key: string, values: Record<string, string | number>) {
  return t(key).replace(/\{(\w+)\}/g, (token, name) => Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : token);
}
