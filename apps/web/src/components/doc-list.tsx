'use client';

import { useState } from 'react';
import { FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { InvoiceTable, invoiceStatus } from './doc-views';
import { EmptyState, Segmented } from './kit';
import { invoices, settledOf, type DocStatus } from '@/lib/demo-data';
import { rp } from '@/lib/format';

const FILTERS: { id: 'semua' | DocStatus; label: string; empty: string }[] = [
  { id: 'semua', label: 'Semua', empty: '' },
  { id: 'draft', label: 'Draf', empty: 'Tidak ada draf faktur.' },
  { id: 'posted', label: 'Diposting', empty: 'Tidak ada faktur yang belum dibayar.' },
  { id: 'partial', label: 'Dibayar sebagian', empty: 'Belum ada faktur yang dibayar sebagian. Faktur pindah ke sini setelah pembayaran pertama diposting.' },
  { id: 'paid', label: 'Lunas', empty: 'Belum ada faktur lunas. Pembayaran PAY-2026-0002 dari PT Cahaya Abadi Teknik masih draf.' },
  { id: 'voided', label: 'Dibatalkan', empty: 'Tidak ada faktur yang dibatalkan.' },
];

export function DocList({ kind = 'penjualan' }: { kind?: 'penjualan' | 'pembelian' }) {
  const rowsAll = invoices.filter((i) => i.kind === kind);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('semua');
  const rows = rowsAll.filter((i) => filter === 'semua' || invoiceStatus(i) === filter);
  const open = rowsAll.filter((i) => ['posted', 'partial'].includes(invoiceStatus(i))).reduce((s, i) => s + i.total - settledOf(i.id), 0);
  const f = FILTERS.find((x) => x.id === filter)!;
  return (
    <>
      <dl className="mb-6 grid grid-cols-1 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3">
        {[
          [kind === 'penjualan' ? 'Piutang terbuka' : 'Utang terbuka', rp(open)],
          ['Draf menunggu posting', String(rowsAll.filter((i) => i.status === 'draft').length)],
          ['Dokumen bulan ini', String(rowsAll.length)],
        ].map(([l, v]) => (
          <div key={l} className="bg-card p-5">
            <dt className="text-sm text-muted-foreground">{l}</dt>
            <dd className="num mt-1 text-lg font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mb-4">
        <Segmented label="Saring status" value={filter} onChange={setFilter} options={FILTERS.map((x) => ({ id: x.id, label: x.label, count: x.id === 'semua' ? rowsAll.length : rowsAll.filter((i) => invoiceStatus(i) === x.id).length }))} />
      </div>
      <div className="rounded-lg border bg-card">
        {rows.length ? <InvoiceTable rows={rows} /> : (
          <EmptyState icon={FileText} title={`Tidak ada dokumen “${f.label.toLowerCase()}”`} action={<Button variant="outline" onClick={() => setFilter('semua')}>Tampilkan semua</Button>}>
            {kind === 'penjualan' ? f.empty : f.empty.replace('faktur', 'tagihan').replace(/Pembayaran PAY.*$/, '')}
          </EmptyState>
        )}
      </div>
    </>
  );
}

