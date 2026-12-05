'use client';

import { useState } from 'react';
import { Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDemo } from '@/components/demo-context';
import { PaymentTable } from '@/components/doc-views';
import { EmptyState, LinkButton, NoDataYet, PageHeader, Segmented } from '@/components/kit';
import { payments } from '@/lib/demo-data';

type Filter = 'all' | 'in' | 'out' | 'draft';

export default function PaymentsPage() {
  const { can } = useDemo();
  const [filter, setFilter] = useState<Filter>('all');
  const rows = payments.filter((p) => filter === 'all' || (filter === 'draft' ? p.status === 'draft' : p.direction === filter));
  return (
    <>
      <PageHeader
        title="Pembayaran"
        description="Pembayaran dialokasikan ke faktur atau tagihan. Jumlah yang dilunasi sama dengan kas ditambah pajak yang dipotong; kelebihan bayar ditolak."
        actions={
          can('draft').ok ? (
            <>
              <LinkButton variant="outline" href="/payments/pay">Bayar pemasok</LinkButton>
              <LinkButton href="/payments/receive">Terima pembayaran</LinkButton>
            </>
          ) : undefined
        }
      />
      <NoDataYet>
        <div className="mb-4">
          <Segmented
            label="Saring pembayaran"
            value={filter}
            onChange={setFilter}
            options={[
              { id: 'all', label: 'Semua', count: payments.length },
              { id: 'in', label: 'Diterima', count: payments.filter((p) => p.direction === 'in').length },
              { id: 'out', label: 'Dibayar', count: payments.filter((p) => p.direction === 'out').length },
              { id: 'draft', label: 'Draf', count: payments.filter((p) => p.status === 'draft').length },
            ]}
          />
        </div>
        <div className="rounded-lg border bg-card">
          {rows.length ? <PaymentTable rows={rows} /> : (
            <EmptyState icon={Wallet} title="Tidak ada pembayaran" action={<Button variant="outline" onClick={() => setFilter('all')}>Tampilkan semua</Button>}>Tidak ada pembayaran pada filter ini.</EmptyState>
          )}
        </div>
      </NoDataYet>
    </>
  );
}
