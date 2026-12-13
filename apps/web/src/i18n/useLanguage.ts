import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import {
  DEFAULT_LANGUAGE,
  LANGUAGE_CODES,
  type LanguageCode,
  LOCALES,
  normalizeLanguage,
} from '@/i18n/registry';

export function useLanguage() {
  const { i18n } = useTranslation();
  const language = normalizeLanguage(i18n.resolvedLanguage ?? i18n.language) ?? DEFAULT_LANGUAGE;

  const setLanguage = useCallback(
    (next: LanguageCode) => {
      if (next === language) return;
      void i18n.changeLanguage(next);
    },
    [i18n, language],
  );

  return {
    language,
    meta: LOCALES[language],
    languages: LANGUAGE_CODES,
    setLanguage,
  };
}
