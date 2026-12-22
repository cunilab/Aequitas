import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { LOCALE_COOKIE, pickLocale } from './locale-shared';

export { LOCALE_COOKIE, LOCALES, parseLocale } from './locale-shared';
export type { Locale } from './locale-shared';

/** No profile read here: sign-in and `SessionProvider` copy the profile locale into the cookie. */
export const resolveLocale = cache(async () => {
  const path = (await headers()).get('x-pathname') ?? '';
  return pickLocale(path, (await cookies()).get(LOCALE_COOKIE)?.value);
});
