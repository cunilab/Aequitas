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
        title={t('payments.pembayaran')}
        description={t('payments.pembayaran-dialokasikan-ke-faktur-atau-tag')}
        actions={
          can('draft').ok ? (
            <>
              <LinkButton variant="outline" href="/payments/pay">{t('payments.bayar-pemasok')}</LinkButton>
              <LinkButton href="/payments/receive">{t('payments.terima-pembayaran')}</LinkButton>
            </>
          ) : undefined
        }
      />
      <NoDataYet>
        <div className="mb-4">
          <Segmented
            label={t('payments.saring-pembayaran')}
            value={filter}
            onChange={setFilter}
            options={[
              { id: 'all', label: t('audit.semua'), count: payments.length },
              { id: 'in', label: t('docViews.diterima'), count: payments.filter((p) => p.direction === 'in').length },
              { id: 'out', label: t('docViews.dibayar'), count: payments.filter((p) => p.direction === 'out').length },
              { id: 'draft', label: t('docViews.draf'), count: payments.filter((p) => p.status === 'draft').length },
            ]}
          />
        </div>
        <div className="rounded-lg border bg-card">
          {rows.length ? <PaymentTable rows={rows} /> : (
            <EmptyState icon={Wallet} title={t('payments.tidak-ada-pembayaran')} action={<Button variant="outline" onClick={() => setFilter('all')}>{t('payments.tampilkan-semua')}</Button>}>{t('payments.tidak-ada-pembayaran-pada-filter-ini')}</EmptyState>
          )}
        </div>
      </NoDataYet>
    </>
  );
}
