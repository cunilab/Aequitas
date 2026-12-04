'use client';

import { useDemo } from '@/components/demo-context';
import { DocList } from '@/components/doc-list';
import { LinkButton, NoDataYet, PageHeader } from '@/components/kit';
import { invoices } from '@/lib/demo-data';

const sales = invoices.filter((i) => i.kind === 'penjualan');

export default function SalesPage() {
  const { can } = useDemo();
  return (
    <>
      <PageHeader
        title="Penjualan"
        description={`Faktur penjualan masa Desember 2026. Posting faktur mengakui pendapatan; pembayaran nanti hanya mengurangi piutang. ${sales.length} faktur.`}
        actions={can('draft').ok ? <LinkButton href="/penjualan/baru">Buat faktur</LinkButton> : undefined}
      />
      <NoDataYet>
        <DocList kind="penjualan" />
      </NoDataYet>
    </>
  );
}
