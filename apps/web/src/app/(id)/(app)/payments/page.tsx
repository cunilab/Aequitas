'use client';

import { useState } from 'react';
import { Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDemo } from '@/components/demo-context';
import { PaymentTable } from '@/components/doc-views';
import { EmptyState, LinkButton, NoDataYet, PageHeader, Segmented } from '@/components/kit';
import { payments } from '@/lib/demo-data';
import { useTranslations } from 'next-intl';

type Filter = 'all' | 'in' | 'out' | 'draft';

export default function PaymentsPage() {
  const t = useTranslations();

  const { can } = useDemo();
  const [filter, setFilter] = useState<Filter>('all');
  const rows = payments.filter((p) => filter === 'all' || (filter === 'draft' ? p.status === 'draft' : p.direction === filter));
  return (
    <>
      <PageHeader
        title={t('payments.payments')}
        description={t('payments.paymentsAllocatedInvoicesBillsSettled')}
        actions={
          can('draft').ok ? (
            <>
              <LinkButton variant="outline" href="/payments/pay">{t('payments.paySupplier')}</LinkButton>
              <LinkButton href="/payments/receive">{t('payments.receivePayment')}</LinkButton>
            </>
          ) : undefined
        }
      />
      <NoDataYet>
        <div className="mb-4">
          <Segmented
            label={t('payments.filterPayments')}
            value={filter}
            onChange={setFilter}
            options={[
              { id: 'all', label: t('audit.all'), count: payments.length },
              { id: 'in', label: t('docViews.received'), count: payments.filter((p) => p.direction === 'in').length },
              { id: 'out', label: t('docViews.paid'), count: payments.filter((p) => p.direction === 'out').length },
              { id: 'draft', label: t('docViews.draft'), count: payments.filter((p) => p.status === 'draft').length },
            ]}
          />
        </div>
        <div className="rounded-lg border bg-card">
          {rows.length ? <PaymentTable rows={rows} /> : (
            <EmptyState icon={Wallet} title={t('payments.thereAreNoPayments')} action={<Button variant="outline" onClick={() => setFilter('all')}>{t('payments.showAll')}</Button>}>{t('payments.noPaymentsMatchThisFilter')}</EmptyState>
          )}
        </div>
      </NoDataYet>
    </>
  );
}
