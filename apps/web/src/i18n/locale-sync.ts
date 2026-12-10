export type SyncLocale = 'id' | 'en';

/** Whether the stored profile locale should overwrite the page cookie.
 * The same identity locale must not push again after the page locale moves,
 * or a language click is undone by the stale session.
 */
export function localeCookiePush(
  seen: string | null,
  identityLocale: string | null | undefined,
  pageLocale: string,
): { seen: string | null; push: SyncLocale | null } {
  if (identityLocale !== 'id' && identityLocale !== 'en') return { seen, push: null };
  if (seen === identityLocale) return { seen, push: null };
  if (identityLocale === pageLocale) return { seen: identityLocale, push: null };
  return { seen: identityLocale, push: identityLocale };
}
