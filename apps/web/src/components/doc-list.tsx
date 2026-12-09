'use client';

import { useState } from 'react';
import { FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { InvoiceTable, invoiceStatus } from './doc-views';
import { EmptyState, Segmented } from './kit';
import { invoices, settledOf, type DocStatus } from '@/lib/demo-data';
import { rp } from '@/lib/format';
import { useTranslations } from 'next-intl';

export function DocList({ kind = 'sales' }: { kind?: 'sales' | 'purchases' }) {
  const t = useTranslations();
const FILTERS: { id: 'all' | DocStatus; label: string; empty: string }[] = [
  { id: 'all', label: t('audit.semua'), empty: '' },
  { id: 'draft', label: t('docViews.draf'), empty: t('docList.tidak-ada-draf-faktur') },
  { id: 'posted', label: t('docViews.diposting'), empty: t('docList.tidak-ada-faktur-yang-belum-dibayar') },
  { id: 'partial', label: t('docList.dibayar-sebagian'), empty: t('docList.belum-ada-faktur-yang-dibayar-sebagian-fak') },
  { id: 'paid', label: t('docList.lunas'), empty: t('docList.belum-ada-faktur-lunas-pembayaran-pay-2026') },
  { id: 'voided', label: t('taxVat.dibatalkan'), empty: t('docList.tidak-ada-faktur-yang-dibatalkan') },
];

  const rowsAll = invoices.filter((i) => i.kind === kind);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const rows = rowsAll.filter((i) => filter === 'all' || invoiceStatus(i) === filter);
  const open = rowsAll.filter((i) => ['posted', 'partial'].includes(invoiceStatus(i))).reduce((s, i) => s + i.total - settledOf(i.id), 0);
  const f = FILTERS.find((x) => x.id === filter)!;
  return (
    <>
      <dl className="mb-6 grid grid-cols-1 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3">
        {[
          [kind === 'sales' ? t('docList.piutang-terbuka') : t('docList.utang-terbuka'), rp(open)],
          [t('docList.draf-menunggu-posting'), String(rowsAll.filter((i) => i.status === 'draft').length)],
          [t('docList.dokumen-bulan-ini'), String(rowsAll.length)],
        ].map(([l, v]) => (
          <div key={l} className="bg-card p-5">
            <dt className="text-sm text-muted-foreground">{l}</dt>
            <dd className="num mt-1 text-lg font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mb-4">
        <Segmented label={t('docList.saring-status')} value={filter} onChange={setFilter} options={FILTERS.map((x) => ({ id: x.id, label: x.label, count: x.id === 'all' ? rowsAll.length : rowsAll.filter((i) => invoiceStatus(i) === x.id).length }))} />
      </div>
      <div className="rounded-lg border bg-card">
        {rows.length ? <InvoiceTable rows={rows} /> : (
          <EmptyState icon={FileText} title={t('docList.tidak-ada-dokumen-p0', { p0: f.label.toLowerCase() })} action={<Button variant="outline" onClick={() => setFilter('all')}>{t('docList.tampilkan-semua')}</Button>}>
            {kind === 'sales' ? f.empty : f.empty.replace('faktur', 'tagihan').replace(/Pembayaran PAY.*$/, '')}
          </EmptyState>
        )}
      </div>
    </>
  );
}

