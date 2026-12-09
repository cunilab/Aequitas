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
import { contactKindLabel } from '@/i18n/labels';
import { useTranslations } from 'next-intl';

export function ContactDetail({ id }: { id: string }) {
  const t = useTranslations();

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
        back={{ href: '/contacts', label: t('appShell.navContacts') }}
        title={p.name}
        description={<span className="flex flex-wrap items-center gap-2">{contactKindLabel(t, p.kind)} {p.pkp ? <Pill tone="accent">PKP</Pill> : <Pill tone="muted">{t('contactsIdContactDetail.bukan-pkp')}</Pill>}</span>}
        actions={
          <>
            <HistoryButton
              record={`Kontak ${p.name}`}
              versions={simpleHistory(
                `contact:${id}`,
                { [t('contactsIdContactDetail.nama')]: p.name, [t('contactsIdContactDetail.jenis')]: contactKindLabel(t, p.kind), NPWP: p.nik ? `NIK ${p.nik}` : p.npwp, PKP: p.pkp ? t('contactsIdContactDetail.ya') : t('contactsIdContactDetail.tidak'), Email: p.email ?? '—', [t('contactsIdContactDetail.alamat')]: p.address },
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
                  label={<><Archive /> {t('contactsIdContactDetail.arsipkan')}</>}
                  title={t('contactsIdContactDetail.arsipkan-p0', { p0: p.name })}
                  description={t('contactsIdContactDetail.kontak-tidak-lagi-muncul-di-pilihan-untuk-')}
                  confirmLabel={t('contactsIdContactDetail.arsipkan-kontak')}
                  needReason
                  onConfirm={() => fakeSave('/contacts', t('contactsIdContactDetail.p0-akan-diarsipkan', { p0: p.name }))}
                />
                <LinkButton variant="outline" href={`/contacts/${id}/edit`}>{t('contactsIdContactDetail.ubah')}</LinkButton>
                {p.kind !== 'supplier' && <LinkButton href="/sales/new">{t('contactsIdContactDetail.buat-faktur')}</LinkButton>}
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
              { label: t('forgotPassword.email'), value: p.email ?? t('contactsIdContactDetail.belum-diisi') },
              { label: t('contactsIdContactDetail.alamat'), value: p.address },
              { label: t('docList.piutang-terbuka'), value: <span className="num font-medium">{rp(b.receivable)}</span> },
              { label: t('docList.utang-terbuka'), value: <span className="num font-medium">{rp(b.payable)}</span> },
            ]}
          />
        </Panel>
        <Tabs defaultValue={bills.length && !sales.length ? 'purchases' : 'sales'} className="gap-4">
          <TabsList className="h-9 max-w-full justify-start overflow-x-auto">
            <TabsTrigger value="sales" className="px-3">{t('contactsIdContactDetail.faktur-penjualan')} <span className="num ml-1 text-xs text-muted-foreground">{sales.length}</span></TabsTrigger>
            <TabsTrigger value="purchases" className="px-3">{t('contactsIdContactDetail.tagihan-pembelian')} <span className="num ml-1 text-xs text-muted-foreground">{bills.length}</span></TabsTrigger>
            <TabsTrigger value="payments" className="px-3">{t('contactsIdContactDetail.pembayaran')} <span className="num ml-1 text-xs text-muted-foreground">{pays.length}</span></TabsTrigger>
          </TabsList>
          <TabsContent value="sales" className="min-w-0 rounded-lg border bg-card">
            {sales.length ? <InvoiceTable rows={sales} showParty={false} /> : (
              <EmptyState icon={FileText} title={t('contactsIdContactDetail.belum-ada-faktur-penjualan')} action={canWrite && p.kind !== 'supplier' ? <LinkButton href="/sales/new">{t('contactsIdContactDetail.buat-faktur')}</LinkButton> : undefined}>
                {t('contactsIdContactDetail.faktur-untuk')} {p.name} {t('contactsIdContactDetail.akan-muncul-di-sini-setelah-dibuat')} </EmptyState>
            )}
          </TabsContent>
          <TabsContent value="purchases" className="min-w-0 rounded-lg border bg-card">
            {bills.length ? <InvoiceTable rows={bills} showParty={false} /> : (
              <EmptyState icon={FileText} title={t('contactsIdContactDetail.belum-ada-tagihan-pembelian')}>{t('contactsIdContactDetail.tagihan-dari')} {p.name} {t('contactsIdContactDetail.akan-muncul-di-sini-setelah-dicatat')}</EmptyState>
            )}
          </TabsContent>
          <TabsContent value="payments" className="min-w-0 rounded-lg border bg-card">
            {pays.length ? <PaymentTable rows={pays} showParty={false} /> : (
              <EmptyState icon={Wallet} title={t('contactsIdContactDetail.belum-ada-pembayaran')}>{t('contactsIdContactDetail.pembayaran-yang-dialokasikan-ke-dokumen')} {p.name} {t('contactsIdContactDetail.akan-muncul-di-sini')}</EmptyState>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}
