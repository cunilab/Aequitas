import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { AdminShell } from '@/components/admin-shell';
import { messagesLayout } from '@/i18n/client-messages';

const Messages = messagesLayout('(id)/admin');

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin');
  return { title: t('operatorTitle') };
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Messages>
      <AdminShell>{children}</AdminShell>
    </Messages>
  );
}
