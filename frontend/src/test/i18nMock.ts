import { t, tReplace } from '../lib/i18n';

export { locale } from '../lib/i18n';

export const useI18n = () => ({ t, tReplace, loaded: true });
