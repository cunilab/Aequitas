'use client';

import Link from 'next/link';
import { Info } from 'lucide-react';
import { ConfirmAction } from '@/components/confirm';
import { useDemo } from '@/components/demo-context';
import { EntryLinesTable } from '@/components/entry-views';
import { HistoryButton, restorePosted } from '@/components/history';
import { Facts, Notice, PageHeader, Panel, Pill } from '@/components/kit';
import { accountByCode, actorById, entryById, invoiceById, partyById, paymentById, simpleHistory, taxDocById } from '@/lib/demo-data';
import { num, rp } from '@/lib/format';
import { DjpBadge } from '../../tax/tracks';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

export function PaymentDetail({ id }: { id: string }) {
  const t = useTranslations();
  const fmt = useFormat();

  const { can, canDiscard, recordPost, fakeSave, periodLocked, actorId } = useDemo();
  const p = paymentById(id)!;
  const party = partyById(p.partyId)!;
  const entry = entryById(p.entryId)!;
  const slip = p.taxDocId ? taxDocById(p.taxDocId) : undefined;
  const inbound = p.direction === 'in';
  const reverseAllowed = !can('draft').ok ? can('draft') : periodLocked ? { ok: false, reason: t('journalIdEntryDetail.reverse.periodLocked') } : { ok: true };

  return (
    <>
      <PageHeader
        back={{ href: '/payments', label: t('appShell.navPayments') }}
        title={p.id}
        description={`${inbound ? t('paymentsIdPaymentDetail.receivedFrom') : t('paymentsIdPaymentDetail.paidTo')} ${party.name}`}
        actions={
          <>
            <HistoryButton
              record={`Pembayaran ${p.id}`}
              versions={simpleHistory(
                `payment:${p.id}`,
                { Tanggal: fmt.date(p.date), Pihak: party.name, 'Kas diterima/dibayar': rp(p.cash), Dipotong: rp(p.withheld), Alokasi: p.allocations.map((a) => a.invoiceId).join(', '), Status: t('paymentsIdPaymentDetail.draft') },
                { at: entry.draftedAt, by: actorById(entry.draftedBy).name, action: 'Draf dibuat' },
                entry.postedBy ? [{ at: entry.postedAt!, by: actorById(entry.postedBy).name, action: 'Diposting', set: { Status: t('paymentsIdPaymentDetail.posted') } }] : [],
              )}
              restore={p.status === 'draft' ? can('draft') : restorePosted(t)}
              onRestore={(m) => fakeSave(undefined, m)}
            />
            {p.status === 'posted' ? <Pill tone="accent">{t('paymentsIdPaymentDetail.posted')}</Pill> : <Pill tone="warning">{t('paymentsIdPaymentDetail.draft')}</Pill>}
          </>
        }
      />
      {p.status === 'draft' && (
        <Notice tone="info" icon={Info} className="mb-6">
          {t('paymentsIdPaymentDetail.afterItIsPosted')} {p.allocations.map((a) => a.invoiceId).join(', ')} {t('paymentsIdPaymentDetail.willSettledRevenueDoesNot')} </Notice>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <Panel>
            <Facts
              items={[
                { label: t('docViews.party'), value: <Link href={`/contacts/${party.id}`} className="text-primary hover:underline">{party.name}</Link> },
                { label: t('bank.date'), value: <span className="num">{fmt.date(p.date)}</span> },
                { label: t('paymentsPaymentForm.cashAccount'), value: `${p.cashAccount} ${accountByCode(p.cashAccount).name}` },
                { label: t('paymentsPaymentForm.kas'), value: <span className="num">{rp(p.cash)}</span> },
                { label: p.withholdingType ? t('paymentsIdPaymentDetail.taxTypeWithheld', { taxType: p.withholdingType }) : t('paymentsPaymentForm.taxWithheld'), value: <span className="num">{rp(p.withheld)}</span> },
                { label: t('paymentsPaymentForm.settled'), value: <span className="num font-semibold">{rp(p.cash + p.withheld)}</span> },
              ]}
            />
          </Panel>
          <Panel title={t('paymentsIdPaymentDetail.allocation')} flush>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2.5 pl-5 font-medium">{t('paymentsIdPaymentDetail.document')}</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">{t('paymentsIdPaymentDetail.documentTotalRp')}</th>
                  <th scope="col" className="py-2.5 pr-5 text-right font-medium">{t('paymentsIdPaymentDetail.allocatedRp')}</th>
                </tr>
              </thead>
              <tbody>
                {p.allocations.map((a) => {
                  const inv = invoiceById(a.invoiceId)!;
                  return (
                    <tr key={a.invoiceId}>
                      <td className="py-2.5 pl-5"><Link prefetch={false} href={`/${inv.kind}/${inv.id}`} className="num font-medium text-primary hover:underline">{inv.id}</Link></td>
                      <td className="num px-3 text-right">{num(inv.total)}</td>
                      <td className="num pr-5 text-right font-medium">{num(a.amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>
          <Panel title={t('paymentsIdPaymentDetail.relatedJournal')} description={entry.id} flush>
            <EntryLinesTable entry={entry} />
          </Panel>
        </div>
        <aside className="space-y-6">
          {slip && (
            <Panel title={inbound ? t('paymentsIdPaymentDetail.withholdingSlipReceived') : t('paymentsIdPaymentDetail.withholdingSlipIssued')}>
              <div className="space-y-2 text-sm">
                <Link href={`/tax/${slip.id}`} className="num block font-medium text-primary hover:underline">{slip.id}</Link>
                <div><DjpBadge doc={slip} /></div>
                <p className="text-xs text-muted-foreground">
                  {slip.taxType} {rp(slip.tax)} {t('paymentsIdPaymentDetail.on')} {rp(slip.dpp)}. {slip.coretaxNumber ? t('paymentsIdPaymentDetail.coretaxNumberCoretaxnumber', { coretaxNumber: slip.coretaxNumber }) : t('paymentsIdPaymentDetail.theNumberNotRecordedYet')}
                </p>
              </div>
            </Panel>
          )}
          <Panel title={t('paymentsIdPaymentDetail.action')}>
            {p.status === 'draft' ? (
              <div className="space-y-3">
                <ConfirmAction
                  allowed={can('post', entry)}
                  label={t('paymentsIdPaymentDetail.postPayment')}
                  title={t('paymentsIdPaymentDetail.confirmPostPaymentid', { paymentId: p.id })}
                  description={t('paymentsIdPaymentDetail.kasCashamountTaxtypeWithheldamountSettle', { cashAmount: rp(p.cash), taxType: p.withholdingType ?? 'tax', withheldAmount: rp(p.withheld), settledAmount: rp(p.cash + p.withheld), selfApprovalNote: entry.draftedBy === actorId ? t('paymentsIdPaymentDetail.selfApprovalNotice') : '' })}
                  confirmLabel={t('dashboard.post')}
                  needReason={entry.draftedBy === actorId}
                  onConfirm={(reason) => { recordPost(entry, reason); fakeSave('/payments', t('paymentsIdPaymentDetail.paymentidWillBePosted', { paymentId: p.id })); }}
                />
                <ConfirmAction variant="outline" allowed={canDiscard(entry.draftedBy)} label={t('paymentsIdPaymentDetail.discardDraft')} title={t('paymentsIdPaymentDetail.confirmDiscardThisPaymentDraft')} description={t('paymentsIdPaymentDetail.theDraftDiscardedNoEffect')} confirmLabel={t('paymentsIdPaymentDetail.discardDraft')} needReason onConfirm={() => fakeSave('/payments', t('paymentsIdPaymentDetail.theDraftWillBeDiscarded'))} />
              </div>
            ) : (
              <ConfirmAction
                variant="outline"
                allowed={reverseAllowed}
                label={t('paymentsIdPaymentDetail.reversePayment')}
                title={t('paymentsIdPaymentDetail.confirmReversePaymentid', { paymentId: p.id })}
                description={t('paymentsIdPaymentDetail.aReversingDraftCreatedAfter')}
                confirmLabel={t('journalIdEntryDetail.reverse.confirmLabel')}
                needReason
                onConfirm={() => fakeSave('/payments', t('paymentsIdPaymentDetail.aReversingDraftWillCreated'))}
              />
            )}
          </Panel>
        </aside>
      </div>
    </>
  );
}
