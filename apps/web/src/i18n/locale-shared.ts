export const LOCALE_COOKIE = 'aequitas_locale';
export const LOCALES = ['id', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

export function parseLocale(value: string | undefined | null): Locale | null {
  return value === 'id' || value === 'en' ? value : null;
}

/**
 * The page cookie, written by the browser. Safari clears what a script stored after 7 days of Safari
 * use with no interaction on the site; a signed-in person gets it back from the profile.
 */
export function writeLocaleCookie(locale: Locale) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

/** The landing URL names its language. Every other page uses the cookie, then Indonesian. */
export function pickLocale(path: string, cookie: string | undefined): Locale {
  if (path === '/') return 'id';
  if (path === '/en' || path.startsWith('/en/')) return 'en';
  return parseLocale(cookie) ?? 'id';
}
