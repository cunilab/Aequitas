import type { Locale } from './locale-shared';

/** Save the profile language, then the page cookie. Throws when either write fails. */
export async function persistLocale(
  next: Locale,
  signedIn: boolean,
  api: (path: string, init: RequestInit) => Promise<unknown>,
) {
  if (signedIn) {
    try {
      await api('/api/profile/locale', { method: 'POST', body: JSON.stringify({ locale: next }) });
    } catch (error) {
      if ((error as { code?: string }).code !== 'offline') throw error;
    }
  }
  const response = await fetch('/locale', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ locale: next }),
  });
  if (!response.ok) throw new Error('locale');
}
