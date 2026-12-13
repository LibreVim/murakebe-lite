/**
 * Locale registry. Adding a language means adding a locale file and one entry
 * here — nothing else in the app hard-codes a language.
 *
 * `dir` and `font` travel with the locale so a future right-to-left language
 * (Arabic, for example) only needs `dir: 'rtl'` and the Arabic font token.
 */
export const LOCALES = {
  en: {
    code: 'en',
    label: 'English',
    endonym: 'English',
    dir: 'ltr',
    font: 'var(--font-sans)',
  },
  tr: {
    code: 'tr',
    label: 'Türkçe',
    endonym: 'Türkçe',
    dir: 'ltr',
    font: 'var(--font-sans)',
  },
} as const;

export type LanguageCode = keyof typeof LOCALES;
export type TextDirection = (typeof LOCALES)[LanguageCode]['dir'];

export const LANGUAGE_CODES = Object.keys(LOCALES) as LanguageCode[];
export const DEFAULT_LANGUAGE: LanguageCode = 'en';

export function isLanguageCode(value: unknown): value is LanguageCode {
  return typeof value === 'string' && value in LOCALES;
}

/** Maps a browser tag such as `tr-TR` onto a registered locale, if one exists. */
export function normalizeLanguage(value: string | null | undefined): LanguageCode | null {
  if (!value) return null;
  const base = value.toLowerCase().split('-')[0] ?? '';
  return isLanguageCode(base) ? base : null;
}
