import type { ReactNode } from 'react';
import { NextIntlClientProvider, type Messages } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { RootHtml } from '@/components/root-html';
import { pickMessages } from '@/i18n/client-messages';
import type { Locale } from '@/i18n/locale-shared';

/** Root layout of one public landing page. Its language is in the URL, so it can be prerendered. */
export function LandingRoot({ locale, segment, messages, children }: {
  locale: Locale;
  segment: '(landing)' | 'en';
  messages: Messages;
  children: ReactNode;
}) {
  setRequestLocale(locale);
  return (
    <RootHtml lang={locale}>
      <NextIntlClientProvider locale={locale} messages={pickMessages(messages, segment)}>{children}</NextIntlClientProvider>
    </RootHtml>
  );
}
