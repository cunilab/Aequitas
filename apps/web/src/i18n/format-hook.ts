'use client';

import { useLocale } from 'next-intl';
import { date, dateTime, num, period, rp, signInAt, type UiLocale } from '@/lib/format';

export function useFormat() {
  const locale: UiLocale = useLocale() === 'en' ? 'en' : 'id';
  return {
    num: (n: number) => num(n),
    count: (n: number) => num(n, locale),
    rp,
    date: (iso: string) => date(iso, locale),
    dateTime: (iso: string) => dateTime(iso, locale),
    signInAt: (iso: string) => signInAt(iso, locale),
    period: (ym: string) => period(ym, locale),
  };
}
