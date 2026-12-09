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
        description={<span className="flex flex-wrap items-center gap-2">{contactKindLabel(t, p.kind)} {p.pkp ? <Pill tone="accent">PKP</Pill> : <Pill tone="muted">{t('contactsIdContactDetail.notPkp')}</Pill>}</span>}
        actions={
          <>
            <HistoryButton
              record={`Kontak ${p.name}`}
              versions={simpleHistory(
                `contact:${id}`,
                { [t('contactsIdContactDetail.name')]: p.name, [t('contactsIdContactDetail.kind')]: contactKindLabel(t, p.kind), NPWP: p.nik ? `NIK ${p.nik}` : p.npwp, PKP: p.pkp ? t('contactsIdContactDetail.yes') : t('contactsIdContactDetail.no'), Email: p.email ?? '—', [t('contactsIdContactDetail.address')]: p.address },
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
                  label={<><Archive /> {t('contactsIdContactDetail.archive')}</>}
                  title={t('contactsIdContactDetail.confirmArchiveContactname', { contactName: p.name })}
                  description={t('contactsIdContactDetail.theContactNoLongerAppears')}
                  confirmLabel={t('contactsIdContactDetail.archiveContact')}
                  needReason
                  onConfirm={() => fakeSave('/contacts', t('contactsIdContactDetail.contactnameWillBeArchived', { contactName: p.name }))}
                />
                <LinkButton variant="outline" href={`/contacts/${id}/edit`}>{t('contactsIdContactDetail.edit')}</LinkButton>
                {p.kind !== 'supplier' && <LinkButton href="/sales/new">{t('contactsIdContactDetail.newInvoice')}</LinkButton>}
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
              { label: t('forgotPassword.email'), value: p.email ?? t('contactsIdContactDetail.notFilledIn') },
              { label: t('contactsIdContactDetail.address'), value: p.address },
              { label: t('docList.openReceivable'), value: <span className="num font-medium">{rp(b.receivable)}</span> },
              { label: t('docList.openPayable'), value: <span className="num font-medium">{rp(b.payable)}</span> },
            ]}
          />
        </Panel>
        <Tabs defaultValue={bills.length && !sales.length ? 'purchases' : 'sales'} className="gap-4">
          <TabsList className="h-9 max-w-full justify-start overflow-x-auto">
            <TabsTrigger value="sales" className="px-3">{t('contactsIdContactDetail.salesInvoice')} <span className="num ml-1 text-xs text-muted-foreground">{sales.length}</span></TabsTrigger>
            <TabsTrigger value="purchases" className="px-3">{t('contactsIdContactDetail.purchaseBills')} <span className="num ml-1 text-xs text-muted-foreground">{bills.length}</span></TabsTrigger>
            <TabsTrigger value="payments" className="px-3">{t('contactsIdContactDetail.payments')} <span className="num ml-1 text-xs text-muted-foreground">{pays.length}</span></TabsTrigger>
          </TabsList>
          <TabsContent value="sales" className="min-w-0 rounded-lg border bg-card">
            {sales.length ? <InvoiceTable rows={sales} showParty={false} /> : (
              <EmptyState icon={FileText} title={t('contactsIdContactDetail.thereNoSalesInvoicesYet')} action={canWrite && p.kind !== 'supplier' ? <LinkButton href="/sales/new">{t('contactsIdContactDetail.newInvoice')}</LinkButton> : undefined}>
                {t('contactsIdContactDetail.invoicesFor')} {p.name} {t('contactsIdContactDetail.willAppearHereAfterThey')} </EmptyState>
            )}
          </TabsContent>
          <TabsContent value="purchases" className="min-w-0 rounded-lg border bg-card">
            {bills.length ? <InvoiceTable rows={bills} showParty={false} /> : (
              <EmptyState icon={FileText} title={t('contactsIdContactDetail.thereNoPurchaseBillsYet')}>{t('contactsIdContactDetail.billsFrom')} {p.name} {t('contactsIdContactDetail.willAppearHereAfterTheyAreRecorded')}</EmptyState>
            )}
          </TabsContent>
          <TabsContent value="payments" className="min-w-0 rounded-lg border bg-card">
            {pays.length ? <PaymentTable rows={pays} showParty={false} /> : (
              <EmptyState icon={Wallet} title={t('contactsIdContactDetail.thereAreNoPaymentsYet')}>{t('contactsIdContactDetail.paymentsAllocatedToTheDocument')} {p.name} {t('contactsIdContactDetail.willAppearHere')}</EmptyState>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}
