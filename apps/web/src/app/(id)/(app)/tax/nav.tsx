'use client';

import { SubNav } from '@/components/kit';
import { useTranslations } from 'next-intl';

export function TaxNav() {
  const t = useTranslations();
  return (
    <SubNav
      items={[
        { href: '/tax', label: t('tax.tabDocuments') },
        { href: '/tax/vat', label: t('tax.tabVatSummary') },
        { href: '/tax/input-vat', label: t('tax.tabInputVat') },
        { href: '/tax/withholding-slips', label: t('tax.tabWithholdingSlips') },
        { href: '/tax/pay-and-file', label: t('tax.tabPayAndFile') },
        { href: '/tax/final-tax', label: t('tax.tabFinalTax') },
      ]}
    />
  );
}
