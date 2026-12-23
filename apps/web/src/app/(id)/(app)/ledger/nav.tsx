'use client';

import { SubNav } from '@/components/kit';
import { useTranslations } from 'next-intl';

export function LedgerNav({ query = '' }: { query?: string }) {
  const t = useTranslations();
  return (
    <SubNav
      items={[
        { href: `/ledger${query}`, label: t('ledger.tabLedger') },
        { href: `/ledger/trial-balance${query}`, label: t('ledger.tabTrialBalance') },
        { href: `/ledger/opening-balances${query}`, label: t('booksOpening.tab') },
      ]}
    />
  );
}
