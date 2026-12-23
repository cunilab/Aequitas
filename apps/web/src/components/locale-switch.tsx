'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { errorText } from '@/lib/use-load';
import { persistLocale } from '@/i18n/persist-locale';
import { useSession } from '@/components/session-context';
import { writeLocaleCookie, type Locale } from '@/i18n/locale-shared';

/** Bahasa Indonesia and English, shown in their own names. */
export function LocaleSwitch({ className = '' }: { className?: string }) {
  const locale = useLocale();
  const t = useTranslations('common');
  const router = useRouter();
  const { state, adopt } = useSession();
  const [pending, setPending] = useState(false);
  const choose = (next: Locale) => {
    if (next === locale || pending) return;
    setPending(true);
    void persistLocale(next, state.status === 'live', api, writeLocaleCookie)
      .then(() => {
        if (state.status === 'live') {
          adopt({ ...state.session, identity: { ...state.session.identity, locale: next } });
        }
        router.refresh();
      })
      .catch((error: unknown) => toast.error(errorText(error)))
      .finally(() => setPending(false));
  };
  return (
    <div className={className} role="group" aria-label={t('languageSwitch')}>
      <button
        type="button"
        className={locale === 'id' ? 'font-medium text-foreground' : 'text-muted-foreground hover:text-foreground'}
        aria-pressed={locale === 'id'}
        disabled={pending}
        onClick={() => choose('id')}
      >
        {t('languageId')}
      </button>
      <span aria-hidden className="px-1 text-muted-foreground">/</span>
      <button
        type="button"
        className={locale === 'en' ? 'font-medium text-foreground' : 'text-muted-foreground hover:text-foreground'}
        aria-pressed={locale === 'en'}
        disabled={pending}
        onClick={() => choose('en')}
      >
        {t('languageEn')}
      </button>
    </div>
  );
}
