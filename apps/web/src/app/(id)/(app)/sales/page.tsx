'use client';

import { useDemo } from '@/components/demo-context';
import { DocList } from '@/components/doc-list';
import { LinkButton, NoDataYet, PageHeader } from '@/components/kit';
import { invoices } from '@/lib/demo-data';
import { useTranslations } from 'next-intl';

const sales = invoices.filter((i) => i.kind === 'sales');

export default function SalesPage() {
  const t = useTranslations();

  const { can } = useDemo();
  return (
    <>
      <PageHeader
        title={t('sales.sales')}
        description={t('sales.salesInvoicesDecember2026Posting', { invoiceCount: sales.length })}
        actions={can('draft').ok ? <LinkButton href="/sales/new">{t('sales.newInvoice')}</LinkButton> : undefined}
      />
      <NoDataYet>
        <DocList kind="sales" />
      </NoDataYet>
    </>
  );
}
