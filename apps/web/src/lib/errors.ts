import type { TFunction } from 'i18next';

import { en } from '@/i18n/locales/en';
import { ApiError } from '@/lib/api';

type ErrorCode = keyof typeof en.errors;
type ErrorKey = `errors.${ErrorCode}`;

const KNOWN_CODES = new Set<string>(Object.keys(en.errors));

const STATUS_FALLBACK: Record<number, ErrorCode> = {
  400: 'invalid_request',
  404: 'not_found',
};

/**
 * Turns a server error into a sentence in the current language. The server
 * sends a stable `error` code; its English `message` is only a last resort.
 */
export function translateError(t: TFunction, error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code && KNOWN_CODES.has(error.code)) {
      return t(`errors.${error.code}` as ErrorKey);
    }

    const fallback = STATUS_FALLBACK[error.status];
    if (fallback) return t(`errors.${fallback}` as ErrorKey);
    if (error.status >= 500) return t('errors.generic');
    if (error.status === 0) return t('errors.network');
    return t('errors.request_failed', { status: error.status });
  }

  if (error instanceof Error && error.message) return error.message;
  return t('errors.generic');
}
