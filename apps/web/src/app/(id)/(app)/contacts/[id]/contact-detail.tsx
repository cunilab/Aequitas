'use client';

import { Archive, FileText, Wallet } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ConfirmAction } from '@/components/confirm';
import { useDemo } from '@/components/demo-context';
import { HistoryButton } from '@/components/history';
import { InvoiceTable, PaymentTable } from '@/components/doc-views';
import { EmptyState, Facts, LinkButton, PageHeader, Panel, Pill } from '@/components/kit';
import { invoices, partyBalance, partyById, payments, simpleHistory } from '@/lib/demo-data';
import { rp } from '@/lib/format';
import { KIND_LABEL } from '../labels';

export function ContactDetail({ id }: { id: string }) {
  const { can, fakeSave } = useDemo();
  const p = partyById(id)!;
  const sales = invoices.filter((i) => i.partyId === id && i.kind === 'sales');
  const bills = invoices.filter((i) => i.partyId === id && i.kind === 'purchases');
  const pays = payments.filter((x) => x.partyId === id);
  const b = partyBalance(id);
  const canWrite = can('draft').ok;

  return (
    <>
      <PageHeader
        back={{ href: '/contacts', label: 'Kontak' }}
        title={p.name}
        description={<span className="flex flex-wrap items-center gap-2">{KIND_LABEL[p.kind]} {p.pkp ? <Pill tone="accent">PKP</Pill> : <Pill tone="muted">Bukan PKP</Pill>}</span>}
        actions={
          <>
            <HistoryButton
              record={`Kontak ${p.name}`}
              versions={simpleHistory(
                `contact:${id}`,
                { Nama: p.name, Jenis: KIND_LABEL[p.kind], NPWP: p.nik ? `NIK ${p.nik}` : p.npwp, PKP: p.pkp ? 'Ya' : 'Tidak', Email: p.email ?? '—', Alamat: p.address },
                { at: '2026-12-01T09:05', by: 'Siti Rahmawati' },
              )}
              restore={can('draft')}
              onRestore={(m) => fakeSave(undefined, m)}
            />
            {canWrite && (
              <>
                <ConfirmAction
                  variant="outline"
                  allowed={{ ok: true }}
                  label={<><Archive /> Arsipkan</>}
                  title={`Arsipkan ${p.name}?`}
                  description="Kontak tidak lagi muncul di pilihan untuk transaksi baru. Faktur, pembayaran dan riwayatnya tetap utuh dan tetap menunjuk ke kontak ini. Kontak bisa diaktifkan kembali sebagai versi baru."
                  confirmLabel="Arsipkan kontak"
                  needReason
                  onConfirm={() => fakeSave('/contacts', `${p.name} akan diarsipkan.`)}
                />
                <LinkButton variant="outline" href={`/contacts/${id}/edit`}>Ubah</LinkButton>
                {p.kind !== 'supplier' && <LinkButton href="/sales/new">Buat faktur</LinkButton>}
              </>
            )}
          </>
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
        <Tabs defaultValue={bills.length && !sales.length ? 'purchases' : 'sales'} className="gap-4">
          <TabsList className="h-9 max-w-full justify-start overflow-x-auto">
            <TabsTrigger value="sales" className="px-3">Faktur penjualan <span className="num ml-1 text-xs text-muted-foreground">{sales.length}</span></TabsTrigger>
            <TabsTrigger value="purchases" className="px-3">Tagihan pembelian <span className="num ml-1 text-xs text-muted-foreground">{bills.length}</span></TabsTrigger>
            <TabsTrigger value="payments" className="px-3">Pembayaran <span className="num ml-1 text-xs text-muted-foreground">{pays.length}</span></TabsTrigger>
          </TabsList>
          <TabsContent value="sales" className="min-w-0 rounded-lg border bg-card">
            {sales.length ? <InvoiceTable rows={sales} showParty={false} /> : (
              <EmptyState icon={FileText} title="Belum ada faktur penjualan" action={canWrite && p.kind !== 'supplier' ? <LinkButton href="/sales/new">Buat faktur</LinkButton> : undefined}>
                Faktur untuk {p.name} akan muncul di sini setelah dibuat.
              </EmptyState>
            )}
          </TabsContent>
          <TabsContent value="purchases" className="min-w-0 rounded-lg border bg-card">
            {bills.length ? <InvoiceTable rows={bills} showParty={false} /> : (
              <EmptyState icon={FileText} title="Belum ada tagihan pembelian">Tagihan dari {p.name} akan muncul di sini setelah dicatat.</EmptyState>
            )}
          </TabsContent>
          <TabsContent value="payments" className="min-w-0 rounded-lg border bg-card">
            {pays.length ? <PaymentTable rows={pays} showParty={false} /> : (
              <EmptyState icon={Wallet} title="Belum ada pembayaran">Pembayaran yang dialokasikan ke dokumen {p.name} akan muncul di sini.</EmptyState>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}
