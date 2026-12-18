import i18n from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import ptBR from './locales/pt-BR.json';
import en from './locales/en.json';
import type { Lang, Localized } from '../types';

export function detectLanguage(): Lang {
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
  return langs.some((l) => l?.toLowerCase().startsWith('pt')) ? 'pt-BR' : 'en';
}

void i18n.use(initReactI18next).init({
  resources: { 'pt-BR': { translation: ptBR }, en: { translation: en } },
  lng: detectLanguage(),
  fallbackLng: 'pt-BR',
  interpolation: { escapeValue: false }
});

export function applyLanguage(lang: Lang) {
  if (i18n.language !== lang) void i18n.changeLanguage(lang);
  document.documentElement.lang = lang;
}

/** Current language plus a helper to pick a bilingual label. */
export function useLang() {
  const { t, i18n: inst } = useTranslation();
  const lang = (inst.language === 'en' ? 'en' : 'pt-BR') as Lang;
  const l = (x: Localized) => x[lang] ?? x['pt-BR'];
  return { t, lang, l };
}

export default i18n;
