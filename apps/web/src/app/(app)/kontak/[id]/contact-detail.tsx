'use client';

import { FileText, Wallet } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useDemo } from '@/components/demo-context';
import { InvoiceTable, PaymentTable } from '@/components/doc-views';
import { EmptyState, Facts, LinkButton, PageHeader, Panel, Pill } from '@/components/kit';
import { invoices, partyBalance, partyById, payments } from '@/lib/demo-data';
import { rp } from '@/lib/format';
import { KIND_LABEL } from '../labels';

export function ContactDetail({ id }: { id: string }) {
  const { can } = useDemo();
  const p = partyById(id)!;
  const sales = invoices.filter((i) => i.partyId === id && i.kind === 'penjualan');
  const bills = invoices.filter((i) => i.partyId === id && i.kind === 'pembelian');
  const pays = payments.filter((x) => x.partyId === id);
  const b = partyBalance(id);
  const canWrite = can('draft').ok;

  return (
    <>
      <PageHeader
        back={{ href: '/kontak', label: 'Kontak' }}
        title={p.name}
        description={<span className="flex flex-wrap items-center gap-2">{KIND_LABEL[p.kind]} {p.pkp ? <Pill tone="accent">PKP</Pill> : <Pill tone="muted">Bukan PKP</Pill>}</span>}
        actions={
          canWrite ? (
            <>
              <LinkButton variant="outline" href={`/kontak/${id}/ubah`}>Ubah</LinkButton>
              {p.kind !== 'pemasok' && <LinkButton href="/penjualan/baru">Buat faktur</LinkButton>}
            </>
          ) : undefined
        }
      />
      <div className="space-y-6">
        <Panel>
          <Facts
            items={[
              { label: p.nik ? 'NIK' : 'NPWP', value: <span className="num">{p.nik ?? p.npwp}</span> },
              { label: 'NITKU', value: <span className="num">{p.nitku}</span> },
              { label: 'Email', value: p.email ?? 'Belum diisi' },
              { label: 'Alamat', value: p.address },
              { label: 'Piutang terbuka', value: <span className="num font-medium">{rp(b.receivable)}</span> },
              { label: 'Utang terbuka', value: <span className="num font-medium">{rp(b.payable)}</span> },
            ]}
          />
        </Panel>
        <Tabs defaultValue={bills.length && !sales.length ? 'tagihan' : 'faktur'} className="gap-4">
          <TabsList className="h-9 max-w-full justify-start overflow-x-auto">
            <TabsTrigger value="faktur" className="px-3">Faktur penjualan <span className="num ml-1 text-xs text-muted-foreground">{sales.length}</span></TabsTrigger>
            <TabsTrigger value="tagihan" className="px-3">Tagihan pembelian <span className="num ml-1 text-xs text-muted-foreground">{bills.length}</span></TabsTrigger>
            <TabsTrigger value="bayar" className="px-3">Pembayaran <span className="num ml-1 text-xs text-muted-foreground">{pays.length}</span></TabsTrigger>
          </TabsList>
          <TabsContent value="faktur" className="min-w-0 rounded-lg border bg-card">
            {sales.length ? <InvoiceTable rows={sales} showParty={false} /> : (
              <EmptyState icon={FileText} title="Belum ada faktur penjualan" action={canWrite && p.kind !== 'pemasok' ? <LinkButton href="/penjualan/baru">Buat faktur</LinkButton> : undefined}>
                Faktur untuk {p.name} akan muncul di sini setelah dibuat.
              </EmptyState>
            )}
          </TabsContent>
          <TabsContent value="tagihan" className="min-w-0 rounded-lg border bg-card">
            {bills.length ? <InvoiceTable rows={bills} showParty={false} /> : (
              <EmptyState icon={FileText} title="Belum ada tagihan pembelian">Tagihan dari {p.name} akan muncul di sini setelah dicatat.</EmptyState>
            )}
          </TabsContent>
          <TabsContent value="bayar" className="min-w-0 rounded-lg border bg-card">
            {pays.length ? <PaymentTable rows={pays} showParty={false} /> : (
              <EmptyState icon={Wallet} title="Belum ada pembayaran">Pembayaran yang dialokasikan ke dokumen {p.name} akan muncul di sini.</EmptyState>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}
