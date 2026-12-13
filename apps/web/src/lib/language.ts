/**
 * The language of the data requests, kept beside the UI language.
 * Kept in its own module so the API client does not depend on i18next.
 */
let language = 'en';

export function setApiLanguage(next: string): void {
  language = next;
}

export function apiLanguage(): string {
  return language;
}
