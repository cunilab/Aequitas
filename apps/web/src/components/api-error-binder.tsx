'use client';

import { useTranslations } from 'next-intl';
import { bindApiErrors } from '@/lib/api-errors';

/** Point API error text at the active catalog before client handlers read it. */
export function ApiErrorBinder() {
  const t = useTranslations('errors');
  bindApiErrors((key) => t(key as 'fallback'));
  return null;
}
