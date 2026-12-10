'use client';

import { SubNav } from '@/components/kit';
import { useTranslations } from 'next-intl';

export function LedgerNav() {
  const t = useTranslations();
  return (
    <SubNav
      items={[
        { href: '/ledger', label: t('ledger.tabLedger') },
        { href: '/ledger/trial-balance', label: t('ledger.tabTrialBalance') },
      ]}
    />
  );
}
