import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { ApiError } from '../api/client';
import en from './en.json';
import ja from './ja.json';
import th from './th.json';
import zhHant from './zh-Hant.json';

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    ja: { translation: ja },
    th: { translation: th },
    'zh-Hant': { translation: zhHant },
  },
  lng: 'zh-Hant',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export default i18n;

// BFF 错误码携带 i18n key（msgKey），命中则直译，否则兜底 generic
export const tError = (e: unknown): string => {
  if (e instanceof ApiError && i18n.exists(e.msgKey)) return i18n.t(e.msgKey);
  return i18n.t('menu_capture.error.generic');
};
