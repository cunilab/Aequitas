'use client';

import { useLocale, useTranslations } from 'next-intl';
import { deviceParts } from '@/lib/device-label';
import { date, dateTime, num, period, rp, signInAt, type UiLocale } from '@/lib/format';

export function useFormat() {
  const locale: UiLocale = useLocale() === 'en' ? 'en' : 'id';
  const t = useTranslations();
  return {
    /** Browser and system from a User-Agent, never the raw string. */
    device: (userAgent: string) => {
      const parts = deviceParts(userAgent);
      if (!parts) return t('profile.unknownDevice');
      return parts.browser && parts.os ? t('profile.browserOnOs', parts) : parts.browser || parts.os;
    },
    num: (n: number) => num(n),
    count: (n: number) => num(n, locale),
    rp,
    date: (iso: string) => date(iso, locale),
    dateTime: (iso: string) => dateTime(iso, locale),
    signInAt: (iso: string) => signInAt(iso, locale),
    period: (ym: string) => period(ym, locale),
  };
}
