import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { resources } from './locales';

// The interface is English only (owner decision 2026-12-15). i18next stays as the one place the screen text is kept.
if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({ resources, lng: 'en', fallbackLng: 'en', interpolation: { escapeValue: false } });
  document.documentElement.lang = 'en';
}
export default i18n;
