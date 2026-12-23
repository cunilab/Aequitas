import { cache } from 'react';
import { cookies } from 'next/headers';
import { LOCALE_COOKIE, parseLocale } from './locale-shared';

export { LOCALE_COOKIE, LOCALES, parseLocale } from './locale-shared';
export type { Locale } from './locale-shared';

/**
 * For `next dev`, where no Worker picks the language: the cookie, then Indonesian. The landing pages name
 * their own. No profile read here: sign-in and `SessionProvider` copy the profile locale into the cookie.
 */
export const resolveLocale = cache(async () => parseLocale((await cookies()).get(LOCALE_COOKIE)?.value) ?? 'id');
