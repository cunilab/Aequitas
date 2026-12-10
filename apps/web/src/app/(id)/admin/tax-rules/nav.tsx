'use client';

import { SubNav } from '@/components/kit';
import { useTranslations } from 'next-intl';

export function TaxRulesNav() {
  const t = useTranslations();
  return (
    <SubNav
      items={[
        { href: '/admin/tax-rules', label: t('adminTaxRulesLayout.tabLibrary') },
        { href: '/admin/tax-rules/imports', label: t('adminTaxRulesLayout.tabImports') },
        { href: '/admin/tax-rules/calendar', label: t('adminTaxRulesLayout.tabCalendar') },
      ]}
    />
  );
}
