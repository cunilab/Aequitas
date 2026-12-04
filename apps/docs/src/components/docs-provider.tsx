'use client';

import { docsRoute, docsUrl, translations } from '@/lib/i18n';
import { i18nProvider } from 'fumadocs-ui/i18n';
import { RootProvider } from 'fumadocs-ui/provider/next';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

export function DocsProvider({ lang, children }: { lang: 'en' | 'id'; children: ReactNode }) {
  const pathname = usePathname();
  const { slugs } = docsRoute(pathname.split('/').filter(Boolean).slice(1));

  return (
    <RootProvider i18n={{
      ...i18nProvider(translations, lang),
      onLocaleChange(locale) {
        if (locale !== lang) window.location.assign(docsUrl(slugs, locale));
      },
    }}>
      {children}
    </RootProvider>
  );
}
