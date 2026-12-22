import { MAX_SETLIST_NAME_LENGTH } from './constants';

export function validateSetlistName(value: string): 'required' | 'tooLong' | null {
  const name = value.trim();
  if (!name) return 'required';
  return name.length > MAX_SETLIST_NAME_LENGTH ? 'tooLong' : null;
}

export function setlistNameError(value: string, t: (key: string) => string) {
  const error = validateSetlistName(value);
  if (error === 'required') return t('setlist.nameRequired');
  if (error === 'tooLong') return t('setlist.nameTooLong').replace('{limit}', String(MAX_SETLIST_NAME_LENGTH));
  return null;
}
