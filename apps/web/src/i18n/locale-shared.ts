export const LOCALE_COOKIE = 'aequitas_locale';
export const LOCALES = ['id', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

export function parseLocale(value: string | undefined | null): Locale | null {
  return value === 'id' || value === 'en' ? value : null;
}

/** The landing URL names its language. Every other page uses the cookie, then Indonesian. */
export function pickLocale(path: string, cookie: string | undefined): Locale {
  if (path === '/') return 'id';
  if (path === '/en' || path.startsWith('/en/')) return 'en';
  return parseLocale(cookie) ?? 'id';
}
