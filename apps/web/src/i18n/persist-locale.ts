import type { Locale } from './locale-shared';

/** Save the profile language, then the page cookie. Throws, and keeps the page language, when the profile refuses. */
export async function persistLocale(
  next: Locale,
  signedIn: boolean,
  api: (path: string, init: RequestInit) => Promise<unknown>,
  writeCookie: (locale: Locale) => void,
) {
  if (signedIn) {
    try {
      await api('/api/profile/locale', { method: 'POST', body: JSON.stringify({ locale: next }) });
    } catch (error) {
      if ((error as { code?: string }).code !== 'offline') throw error;
    }
  }
  writeCookie(next);
}
