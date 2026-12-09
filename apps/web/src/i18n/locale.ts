import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { LOCALE_COOKIE, parseLocale, type Locale } from './locale-shared';

export { LOCALE_COOKIE, LOCALES, parseLocale } from './locale-shared';
export type { Locale } from './locale-shared';

async function profileLocale(cookieHeader: string, host: string | null): Promise<Locale | null> {
  const base = process.env.NODE_ENV === 'production'
    ? host ? `https://${host}` : null
    : 'http://127.0.0.1:8787';
  if (!base) return null;
  try {
    const response = await fetch(`${base}/api/session`, {
      headers: { cookie: cookieHeader },
      cache: 'no-store',
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { identity?: { locale?: string } };
    return parseLocale(body.identity?.locale);
  } catch {
    return null;
  }
}

/** Profile locale, then the cookie, then Indonesian. Landing URLs keep their own language. */
export const resolveLocale = cache(async (): Promise<Locale> => {
  const headerStore = await headers();
  const path = headerStore.get('x-pathname') ?? '';
  if (path === '/' || path === '') return 'id';
  if (path === '/en' || path.startsWith('/en/')) return 'en';
  const cookieStore = await cookies();
  const session = cookieStore.get('__Host-session')?.value;
  if (session) {
    const host = headerStore.get('x-forwarded-host') ?? headerStore.get('host');
    const profile = await profileLocale(cookieStore.toString(), host);
    if (profile) return profile;
  }
  return parseLocale(cookieStore.get(LOCALE_COOKIE)?.value) ?? 'id';
});
