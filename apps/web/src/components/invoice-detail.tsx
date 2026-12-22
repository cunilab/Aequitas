'use client';

import Link from 'next/link';
import { AlertTriangle, Info } from 'lucide-react';
import { ConfirmAction } from './confirm';
import { useDemo } from './demo-context';
import { invoiceStatus, PaymentTable } from './doc-views';
import { EntryLinesTable } from './entry-views';
import { HistoryButton, restorePosted } from './history';
import { DocStatusPill, Facts, LinkButton, Notice, PageHeader, Panel } from './kit';
import { CreditBadge, DjpBadge } from '@/app/(id)/(app)/tax/tracks';
import { actorById, entryById, invoiceById, partyById, payments, settledOf, simpleHistory, taxDocById } from '@/lib/demo-data';
import { date, num, period, rp } from '@/lib/format';
import { useFormat } from '@/i18n/format-hook';
import { uiText } from '@/i18n/labels';
import { useTranslations } from 'next-intl';

export function InvoiceDetail({ id }: { id: string }) {
  const t = useTranslations();
  const fmt = useFormat();

  const { can, canDiscard, recordPost, fakeSave, actorId } = useDemo();
  const inv = invoiceById(id)!;
  const sale = inv.kind === 'sales';
  const base = sale ? '/sales' : '/purchases';
  const party = partyById(inv.partyId)!;
  const entry = entryById(inv.entryId)!;
  const tax = inv.taxDocId ? taxDocById(inv.taxDocId) : undefined;
  const status = invoiceStatus(inv);
  const pays = payments.filter((p) => p.allocations.some((a) => a.invoiceId === inv.id));
  const settled = settledOf(inv.id);
  const postedPayment = pays.some((p) => p.status === 'posted');
  const voidAllowed = !can('draft').ok
    ? can('draft')
    : postedPayment
      ? { ok: false, reason: t('invoiceDetail.aPostedPaymentExistsDocument') }
      : { ok: true };

  return (
    <>
      <PageHeader
        back={{ href: base, label: sale ? t('appShell.navSales') : t('appShell.navPurchases') }}
        phase={sale ? undefined : 2}
        title={inv.id}
        description={`${sale ? t('invoiceDetail.salesInvoice') : t('invoiceDetail.purchaseBills')} ${sale ? t('invoiceDetail.to') : t('accountViews.seatsOfPrefix')} ${party.name}`}
        actions={
          <>
            <HistoryButton
              record={`${sale ? t('invoiceDetail.salesInvoice') : t('invoiceDetail.purchaseBills')} ${inv.id}`}
              versions={simpleHistory(
                `invoice:${inv.id}`,
                { Tanggal: fmt.date(inv.date), [t('docViews.due')]: fmt.date(inv.dueDate), Uraian: inv.description, Total: rp(inv.total), Status: t('docViews.draft') },
                { at: entry.draftedAt, by: actorById(entry.draftedBy).name, action: 'Draf dibuat' },
                [
                  ...(entry.postedBy ? [{ at: entry.postedAt!, by: actorById(entry.postedBy).name, action: 'Diposting', set: { Status: t('docViews.posted') } }] : []),
                  ...(status === 'voided' ? [{ at: '2026-12-19T09:15', by: 'Budi Santoso', action: 'Dibatalkan', reason: inv.voidReason, set: { Status: t('invoiceDetail.voidedReversedByReversedbyid', { reversedById: inv.reversedBy ?? '' }) } }] : []),
                ],
              )}
              restore={inv.status === 'draft' ? can('draft') : restorePosted(t)}
              onRestore={(m) => fakeSave(undefined, m)}
            />
            <DocStatusPill status={status} />
          </>
        }
      />

      {status === 'voided' && (
        <Notice tone="info" icon={Info} className="mb-6">
          {t('invoiceDetail.voidedWithAReversingEntry')} <Link href={`/journal/${inv.reversedBy}`} className="num font-medium underline">{inv.reversedBy}</Link>{t('invoiceDetail.reasonSuffix')} {inv.voidReason}{t('invoiceDetail.originalEntryReversedSuffix')} </Notice>
      )}
      {status === 'draft' && sale && (
        <Notice tone="info" icon={Info} className="mb-6">
          {t('invoiceDetail.postingThisInvoiceRecognizesRevenue')} {rp(inv.subtotal)} {t('invoiceDetail.andOutputPpn')} {rp(inv.vat)} {t('invoiceDetail.on')} {fmt.date(inv.date)}{t('invoiceDetail.laterPaymentNoRevenueSuffix')} </Notice>
      )}
      {tax?.flag && (
        <Notice icon={AlertTriangle} className="mb-6">
          {tax.flag && uiText(t, tax.flag)} <Link href={`/tax/${tax.id}`} className="font-medium underline">{t('invoiceDetail.openTheTaxDocument')}</Link>
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <Panel>
            <Facts
              items={[
                { label: sale ? t('admin.customers') : t('docViews.supplier'), value: <Link href={`/contacts/${party.id}`} className="text-primary hover:underline">{party.name}</Link> },
                { label: 'NPWP', value: <span className="num">{party.npwp}</span> },
                { label: sale ? t('invoiceDetail.deliveryDate') : t('purchasesNew.billDate'), value: <span className="num">{fmt.date(inv.date)}</span> },
                { label: t('docViews.due'), value: <span className="num">{fmt.date(inv.dueDate)}</span> },
                ...(inv.reference ? [{ label: t('invoiceDetail.numberFromTheSupplier'), value: <span className="num">{inv.reference}</span> }] : []),
                { label: t('appShell.navJournal'), value: <Link href={`/journal/${entry.id}`} className="num text-primary hover:underline">{entry.id}</Link> },
              ]}
            />
          </Panel>

          <Panel title={t('invoiceDetail.details')} flush>
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2.5 pl-5 font-medium">{t('invoiceDetail.description')}</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">{t('invoiceDetail.sellingPriceRp')}</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">{t('invoiceDetail.dpp1112Rp')}</th>
                    <th scope="col" className="py-2.5 pr-5 text-right font-medium">{t('invoiceDetail.ppn12PercentRp')}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b">
                    <td className="py-2.5 pl-5">{inv.description}</td>
                    <td className="num px-3 text-right">{num(inv.subtotal)}</td>
                    <td className="num px-3 text-right">{num(inv.dpp)}</td>
                    <td className="num pr-5 text-right">{num(inv.vat)}</td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr className="bg-muted/50 font-semibold">
                    <td className="py-3 pl-5" colSpan={3}>{t('invoiceDetail.total')} {sale ? 'piutang' : 'utang'}</td>
                    <td className="num py-3 pr-5 text-right">{num(inv.total)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Panel>

          <Panel title={t('invoiceDetail.relatedJournal')} description={`${entry.id}, ${entry.status === 'posted' ? t('kit.posted') : t('kit.draft')}`} flush>
            <EntryLinesTable entry={entry} />
          </Panel>

          <Panel title={t('invoiceDetail.payments')} flush action={sale && ['posted', 'partial'].includes(status) && can('draft').ok ? <LinkButton variant="outline" href="/payments/receive" className="h-8">{t('invoiceDetail.receivePayment')}</LinkButton> : !sale && ['posted', 'partial'].includes(status) && can('draft').ok ? <LinkButton variant="outline" href="/payments/pay" className="h-8">{t('invoiceDetail.payBill')}</LinkButton> : undefined}>
            {pays.length ? <PaymentTable rows={pays} showParty={false} /> : <p className="px-5 py-6 text-center text-sm text-muted-foreground">{t('invoiceDetail.thereNoPaymentsDocumentYet')}</p>}
          </Panel>
        </div>

        <aside className="space-y-6">
          <Panel title={t('invoiceDetail.settlement')}>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t('invoiceDetail.total')}</dt><dd className="num">{rp(inv.total)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t('invoiceDetail.settledCashWithholding')}</dt><dd className="num">{rp(settled)}</dd></div>
              <div className="flex justify-between gap-3 border-t pt-2 font-semibold"><dt>{t('invoiceDetail.remaining')}</dt><dd className="num">{rp(status === 'voided' || status === 'draft' ? 0 : inv.total - settled)}</dd></div>
            </dl>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={t('invoiceDetail.settledPercentPercent', { percent: Math.round((settled / inv.total) * 100) })}>
              <div className="h-full bg-primary" style={{ width: `${(settled / inv.total) * 100}%` }} />
            </div>
            {pays.some((p) => p.status === 'draft') && <p className="mt-3 text-xs text-muted-foreground">{t('invoiceDetail.thereDraftPaymentSettlementCounted')}</p>}
          </Panel>

          {tax && (
            <Panel title={sale ? t('invoiceDetail.fakturPajak') : t('invoiceDetail.inputFaktur')}>
              <div className="space-y-3 text-sm">
                <Link href={`/tax/${tax.id}`} className="num block font-medium text-primary hover:underline">{tax.id}</Link>
                <div className="flex flex-wrap gap-2"><DjpBadge doc={tax} />{!sale && <CreditBadge doc={tax} />}</div>
                <p className="text-xs text-muted-foreground">
                  {tax.coretaxNumber ? t('invoiceDetail.coretaxNumberCoretaxnumber', { coretaxNumber: tax.coretaxNumber }) : t('invoiceDetail.theInvoiceNumberHasNot')} {t('invoiceDetail.theCoretaxStatusDoesNot')} {!sale && t('invoiceDetail.creditDeadlineCreditdeadline', { creditDeadline: fmt.period('2027-03') })}
                </p>
              </div>
            </Panel>
          )}

          <Panel title={t('invoiceDetail.action')}>
            {status === 'draft' ? (
              <div className="space-y-3">
                <ConfirmAction
                  allowed={can('post', entry)}
                  label={sale ? t('invoiceDetail.postInvoice') : t('invoiceDetail.postBill')}
                  title={t('invoiceDetail.confirmPostInvoiceid', { invoiceId: inv.id })}
                  description={(sale ? t('invoiceDetail.revenueRevenueOutputPpnOutputvat', { revenue: rp(inv.subtotal), outputVat: rp(inv.vat), invoiceDate: fmt.date(inv.date) }) : t('invoiceDetail.thePayableTotalamountRecordedAfter', { totalAmount: rp(inv.total) })) + (entry.draftedBy === actorId ? t('invoiceDetail.selfApprovalNotice') : '')}
                  confirmLabel={t('dashboard.post')}
                  needReason={entry.draftedBy === actorId}
                  onConfirm={(reason) => { recordPost(entry, reason); fakeSave(base, t('invoiceDetail.invoiceidJournalEntryidWillPosted', { invoiceId: inv.id, entryId: entry.id })); }}
                />
                <ConfirmAction
                  variant="outline"
                  allowed={canDiscard(entry.draftedBy)}
                  label={t('invoiceDetail.discardDraft')}
                  title={t('invoiceDetail.confirmDiscardThisDraft')}
                  description={t('invoiceDetail.theDraftDiscardedLeavesLists')}
                  confirmLabel={t('invoiceDetail.discardDraft')}
                  needReason
                  onConfirm={() => fakeSave(base, t('paymentsIdPaymentDetail.theDraftWillBeDiscarded'))}
                />
              </div>
            ) : status === 'voided' ? (
              <p className="text-sm text-muted-foreground">{t('invoiceDetail.theDocumentVoidedThereNo')}</p>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">{t('invoiceDetail.aPostedDocumentPermanentVoiding')}</p>
                <ConfirmAction
                  variant="destructive"
                  allowed={voidAllowed}
                  label={sale ? t('invoiceDetail.voidTheInvoice') : t('invoiceDetail.voidTheBill')}
                  title={t('invoiceDetail.confirmVoidInvoiceid', { invoiceId: inv.id })}
                  description={t('invoiceDetail.aReversingDraftEntryidWill', { entryId: entry.id, coretaxNote: sale ? t('invoiceDetail.alsoVoidFakturPajakCoretax') : '' })}
                  confirmLabel={t('invoiceDetail.createReversal')}
                  needReason
                  onConfirm={() => fakeSave(base, t('invoiceDetail.reversingDraftEntryidWillCreated', { entryId: entry.id }))}
                />
              </div>
            )}
          </Panel>
        </aside>
      </div>
    </>
  );
}
