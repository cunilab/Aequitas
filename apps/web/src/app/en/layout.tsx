import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en';
import { RootHtml } from '@/components/root-html';

export default function EnglishLayout({ children }: { children: ReactNode }) {
  return <RootHtml lang="en"><NextIntlClientProvider locale="en" messages={messages}>{children}</NextIntlClientProvider></RootHtml>;
}
