export const LOCALE_COOKIE = 'aequitas_locale';
export const LOCALES = ['id', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

export function parseLocale(value: string | undefined | null): Locale | null {
  return value === 'id' || value === 'en' ? value : null;
}
