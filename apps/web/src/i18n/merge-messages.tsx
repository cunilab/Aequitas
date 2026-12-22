'use client';

import type { ReactNode } from 'react';
import { NextIntlClientProvider, useLocale, useMessages, type Messages } from 'next-intl';

/** A nested provider replaces messages, so keep the namespaces the parent already sent. */
export function MergeMessages({ messages, children }: { messages: Partial<Messages>; children: ReactNode }) {
  const locale = useLocale();
  const parent = useMessages();
  return (
    <NextIntlClientProvider locale={locale} messages={{ ...parent, ...messages }}>
      {children}
    </NextIntlClientProvider>
  );
}
