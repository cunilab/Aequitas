import Link from 'next/link';
import type { ReactNode } from 'react';
import { LocaleSwitch } from '@/components/locale-switch';
import { getTranslations } from 'next-intl/server';
import { messagesLayout } from '@/i18n/client-messages';

const Messages = messagesLayout('(id)/(auth)');

export default async function AuthLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations();

  return (
    <Messages>
      <div className="flex min-h-screen flex-col">
        <header className="flex h-14 items-center border-b bg-card px-4 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
            <svg viewBox="0 0 24 24" className="size-6 text-primary" aria-hidden>
              <path d="M12 3v17M5 20h14M4 8h16" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
              <path d="M4 8l-2.5 6h5L4 8zM20 8l-2.5 6h5L20 8z" fill="currentColor" opacity=".9" />
            </svg>
            {t('layout.brandName')} </Link>
          <span className="ml-auto flex items-center gap-4 text-xs text-muted-foreground">
            <span>{t('layout.authSubtitle')}</span>
            <LocaleSwitch />
          </span>
        </header>
        <main id="content" className="flex flex-1 justify-center px-4 py-10 sm:py-16">{children}</main>
      </div>
    </Messages>
  );
}
