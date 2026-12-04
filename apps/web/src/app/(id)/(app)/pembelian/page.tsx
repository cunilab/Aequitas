'use client';

import { useDemo } from '@/components/demo-context';
import { DocList } from '@/components/doc-list';
import { LinkButton, NoDataYet, PageHeader } from '@/components/kit';

export default function PurchasesPage() {
  const { can } = useDemo();
  return (
    <>
      <PageHeader
        title="Pembelian"
        phase={2}
        description="Tagihan dari pemasok. PPN masukan masuk antrean pengkreditan dan baru dikreditkan setelah fakturnya disetujui DJP dan ditinjau."
        actions={can('draft').ok ? <LinkButton href="/pembelian/baru">Catat tagihan</LinkButton> : undefined}
      />
      <NoDataYet>
        <DocList kind="pembelian" />
      </NoDataYet>
    </>
  );
}
