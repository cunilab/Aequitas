'use client';

import { useDemo } from '@/components/demo-context';
import { DocList } from '@/components/doc-list';
import { LinkButton, NoDataYet, PageHeader } from '@/components/kit';
import { useTranslations } from 'next-intl';

export default function PurchasesPage() {
  const t = useTranslations();

  const { can } = useDemo();
  return (
    <>
      <PageHeader
        title={t('purchases.pembelian')}
        phase={2}
        description={t('purchases.tagihan-dari-pemasok-ppn-masukan-masuk-ant')}
        actions={can('draft').ok ? <LinkButton href="/purchases/new">{t('purchases.catat-tagihan')}</LinkButton> : undefined}
      />
      <NoDataYet>
        <DocList kind="purchases" />
      </NoDataYet>
    </>
  );
}
