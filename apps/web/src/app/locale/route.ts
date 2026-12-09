import { cookies } from 'next/headers';
import { LOCALE_COOKIE, parseLocale } from '@/i18n/locale-shared';

export async function POST(request: Request) {
  let locale;
  try {
    locale = parseLocale((await request.json()).locale);
  } catch {
    locale = null;
  }
  if (!locale) return Response.json({ error: 'invalid_request' }, { status: 400 });
  const store = await cookies();
  store.set(LOCALE_COOKIE, locale, {
    path: '/',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 365,
    secure: process.env.NODE_ENV === 'production',
  });
  return Response.json({ locale });
}
