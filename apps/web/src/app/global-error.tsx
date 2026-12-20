'use client';

import { useEffect, useState } from 'react';
import { createTranslator } from 'next-intl';
import { RootHtml } from '@/components/root-html';
import { Button, buttonVariants } from '@/components/ui/button';
import { LOCALE_COOKIE } from '@/i18n/locale-shared';
import en from '../../messages/en/notFound.json';
import id from '../../messages/id/notFound.json';

export default function GlobalError() {
  const [locale, setLocale] = useState<'id' | 'en'>('id');
  useEffect(() => {
    const englishLanding = window.location.pathname === '/en';
    const englishCookie = document.cookie.split(';').some((cookie) => cookie.trim() === `${LOCALE_COOKIE}=en`);
    if (englishLanding || (window.location.pathname !== '/' && englishCookie)) setLocale('en');
  }, []);
  const t = createTranslator({ locale, messages: { notFound: locale === 'en' ? en : id } });
  return (
    <RootHtml lang={locale}>
      <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <p className="num text-sm text-muted-foreground">500</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{t('notFound.serverTitle')}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t('notFound.serverHelp')}</p>
        <div className="mt-6 flex gap-2">
          <Button onClick={() => window.location.reload()}>{t('notFound.reload')}</Button>
          <a className={buttonVariants({ variant: 'outline' })} href={locale === 'en' ? '/en' : '/'}>{t('notFound.backHome')}</a>
        </div>
      </main>
    </RootHtml>
  );
}
