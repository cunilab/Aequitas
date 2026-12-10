'use client';

import { SubNav } from '@/components/kit';
import { useTranslations } from 'next-intl';

export function BankNav() {
  const t = useTranslations();
  return (
    <SubNav
      items={[
        { href: '/bank', label: t('bank.tabReconciliation') },
        { href: '/bank/upload', label: t('bank.tabUploadCsv') },
        { href: '/bank/record', label: t('bank.tabManual') },
      ]}
    />
  );
}
