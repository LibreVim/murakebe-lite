import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import { en } from '@/i18n/locales/en';
import { tr } from '@/i18n/locales/tr';
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_CODES,
  type LanguageCode,
  LOCALES,
  normalizeLanguage,
} from '@/i18n/registry';
import { setApiLanguage } from '@/lib/language';
import { readStored } from '@/lib/storage';

export const LANGUAGE_STORAGE_KEY = 'murakebe-language';

const resources = {
  en: { translation: en },
  tr: { translation: tr },
} as const;

/** Stored choice first, then the browser's preference, then English. */
export function detectLanguage(): LanguageCode {
  try {
    const stored = readStored(LANGUAGE_STORAGE_KEY);
    if (stored && normalizeLanguage(stored)) return normalizeLanguage(stored) as LanguageCode;
  } catch {
    // Storage can be unavailable; detection simply falls through.
  }

  if (typeof navigator !== 'undefined') {
    for (const tag of navigator.languages ?? [navigator.language]) {
      const match = normalizeLanguage(tag);
      if (match) return match;
    }
  }

  return DEFAULT_LANGUAGE;
}

export function applyDocumentLanguage(language: LanguageCode): void {
  if (typeof document === 'undefined') return;
  const meta = LOCALES[language];
  document.documentElement.lang = meta.code;
  document.documentElement.dir = meta.dir;
  document.documentElement.style.setProperty('--locale-font', meta.font);
  setApiLanguage(meta.code);
}

void i18n.use(initReactI18next).init({
  resources,
  lng: detectLanguage(),
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: LANGUAGE_CODES,
  load: 'languageOnly',
  initAsync: false,
  interpolation: { escapeValue: false },
  returnNull: false,
});

i18n.on('languageChanged', (language) => {
  const code = normalizeLanguage(language) ?? DEFAULT_LANGUAGE;
  applyDocumentLanguage(code);
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, code);
  } catch {
    // The choice still applies for this session.
  }
});

applyDocumentLanguage(normalizeLanguage(i18n.resolvedLanguage) ?? DEFAULT_LANGUAGE);

export { i18n };
