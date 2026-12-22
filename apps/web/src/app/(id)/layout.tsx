import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { RootHtml } from '@/components/root-html';
import { ApiErrorBinder } from '@/components/api-error-binder';
import { SessionProvider } from '@/components/session-context';
import { pickMessages } from '@/i18n/client-messages';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('common');
  return { title: t('appTitle'), description: t('appDescription') };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const messages = await getMessages();
  return (
    <RootHtml lang={locale}>
      <NextIntlClientProvider locale={locale} messages={pickMessages(messages, '(id)')}>
        <SessionProvider>
          <ApiErrorBinder />
          {children}
        </SessionProvider>
      </NextIntlClientProvider>
    </RootHtml>
  );
}
