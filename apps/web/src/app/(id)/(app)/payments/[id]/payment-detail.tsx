'use client';

import Link from 'next/link';
import { Info } from 'lucide-react';
import { ConfirmAction } from '@/components/confirm';
import { useDemo } from '@/components/demo-context';
import { EntryLinesTable } from '@/components/entry-views';
import { HistoryButton, RESTORE_POSTED } from '@/components/history';
import { Facts, Notice, PageHeader, Panel, Pill } from '@/components/kit';
import { accountByCode, actorById, entryById, invoiceById, partyById, paymentById, simpleHistory, taxDocById } from '@/lib/demo-data';
import { date, num, rp } from '@/lib/format';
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
  const reverseAllowed = !can('draft').ok ? can('draft') : periodLocked ? { ok: false, reason: t('journalIdEntryDetail.periode-terkunci-pembalikan-harus-dipostin') } : { ok: true };

  return (
    <>
      <PageHeader
        back={{ href: '/payments', label: t('appShell.navPayments') }}
        title={p.id}
        description={`${inbound ? t('paymentsIdPaymentDetail.diterima-dari') : t('paymentsIdPaymentDetail.dibayar-kepada')} ${party.name}`}
        actions={
          <>
            <HistoryButton
              record={`Pembayaran ${p.id}`}
              versions={simpleHistory(
                `payment:${p.id}`,
                { Tanggal: fmt.date(p.date), Pihak: party.name, 'Kas diterima/dibayar': rp(p.cash), Dipotong: rp(p.withheld), Alokasi: p.allocations.map((a) => a.invoiceId).join(', '), Status: t('paymentsIdPaymentDetail.draf') },
                { at: entry.draftedAt, by: actorById(entry.draftedBy).name, action: 'Draf dibuat' },
                entry.postedBy ? [{ at: entry.postedAt!, by: actorById(entry.postedBy).name, action: 'Diposting', set: { Status: t('paymentsIdPaymentDetail.diposting') } }] : [],
              )}
              restore={p.status === 'draft' ? can('draft') : RESTORE_POSTED}
              onRestore={(m) => fakeSave(undefined, m)}
            />
            {p.status === 'posted' ? <Pill tone="accent">{t('paymentsIdPaymentDetail.diposting')}</Pill> : <Pill tone="warning">{t('paymentsIdPaymentDetail.draf')}</Pill>}
          </>
        }
      />
      {p.status === 'draft' && (
        <Notice tone="info" icon={Info} className="mb-6">
          {t('paymentsIdPaymentDetail.setelah-diposting')} {p.allocations.map((a) => a.invoiceId).join(', ')} {t('paymentsIdPaymentDetail.akan-lunas-pendapatan-tidak-bertambah-pemb')} </Notice>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <Panel>
            <Facts
              items={[
                { label: t('docViews.pihak'), value: <Link href={`/contacts/${party.id}`} className="text-primary hover:underline">{party.name}</Link> },
                { label: t('bank.tanggal'), value: <span className="num">{fmt.date(p.date)}</span> },
                { label: t('paymentsPaymentForm.akun-kas'), value: `${p.cashAccount} ${accountByCode(p.cashAccount).name}` },
                { label: t('paymentsPaymentForm.kas'), value: <span className="num">{rp(p.cash)}</span> },
                { label: p.withholdingType ? `${p.withholdingType} dipotong` : t('paymentsPaymentForm.pajak-dipotong'), value: <span className="num">{rp(p.withheld)}</span> },
                { label: t('paymentsPaymentForm.dilunasi'), value: <span className="num font-semibold">{rp(p.cash + p.withheld)}</span> },
              ]}
            />
          </Panel>
          <Panel title={t('paymentsIdPaymentDetail.alokasi')} flush>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2.5 pl-5 font-medium">{t('paymentsIdPaymentDetail.dokumen')}</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">{t('paymentsIdPaymentDetail.total-dokumen-rp')}</th>
                  <th scope="col" className="py-2.5 pr-5 text-right font-medium">{t('paymentsIdPaymentDetail.dialokasikan-rp')}</th>
                </tr>
              </thead>
              <tbody>
                {p.allocations.map((a) => {
                  const inv = invoiceById(a.invoiceId)!;
                  return (
                    <tr key={a.invoiceId}>
                      <td className="py-2.5 pl-5"><Link href={`/${inv.kind}/${inv.id}`} className="num font-medium text-primary hover:underline">{inv.id}</Link></td>
                      <td className="num px-3 text-right">{num(inv.total)}</td>
                      <td className="num pr-5 text-right font-medium">{num(a.amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>
          <Panel title={t('paymentsIdPaymentDetail.jurnal-terkait')} description={entry.id} flush>
            <EntryLinesTable entry={entry} />
          </Panel>
        </div>
        <aside className="space-y-6">
          {slip && (
            <Panel title={inbound ? t('paymentsIdPaymentDetail.bukti-potong-diterima') : t('paymentsIdPaymentDetail.bukti-potong-dibuat')}>
              <div className="space-y-2 text-sm">
                <Link href={`/tax/${slip.id}`} className="num block font-medium text-primary hover:underline">{slip.id}</Link>
                <div><DjpBadge doc={slip} /></div>
                <p className="text-xs text-muted-foreground">
                  {slip.taxType} {rp(slip.tax)} {t('paymentsIdPaymentDetail.atas')} {rp(slip.dpp)}. {slip.coretaxNumber ? t('paymentsIdPaymentDetail.nomor-coretax-p0', { p0: slip.coretaxNumber }) : t('paymentsIdPaymentDetail.nomor-belum-dicatat')}
                </p>
              </div>
            </Panel>
          )}
          <Panel title={t('paymentsIdPaymentDetail.tindakan')}>
            {p.status === 'draft' ? (
              <div className="space-y-3">
                <ConfirmAction
                  allowed={can('post', entry)}
                  label={t('paymentsIdPaymentDetail.posting-pembayaran')}
                  title={t('paymentsIdPaymentDetail.posting-p0', { p0: p.id })}
                  description={t('paymentsIdPaymentDetail.kas-p0-dan-p1-p2-melunasi-p3-setelah-dip', { p0: rp(p.cash), p1: p.withholdingType ?? 'tax', p2: rp(p.withheld), p3: rp(p.cash + p.withheld), p4: entry.draftedBy === actorId ? t('paymentsIdPaymentDetail.anda-memposting-draf-sendiri-persetujuan-s') : '' })}
                  confirmLabel={t('dashboard.posting')}
                  needReason={entry.draftedBy === actorId}
                  onConfirm={(reason) => { recordPost(entry, reason); fakeSave('/payments', t('paymentsIdPaymentDetail.p0-akan-diposting', { p0: p.id })); }}
                />
                <ConfirmAction variant="outline" allowed={canDiscard(entry.draftedBy)} label={t('paymentsIdPaymentDetail.buang-draf')} title={t('paymentsIdPaymentDetail.buang-draf-pembayaran')} description={t('paymentsIdPaymentDetail.draf-berstatus-dibuang-tanpa-efek-ke-buku-')} confirmLabel={t('paymentsIdPaymentDetail.buang-draf')} needReason onConfirm={() => fakeSave('/payments', t('paymentsIdPaymentDetail.draf-akan-dibuang'))} />
              </div>
            ) : (
              <ConfirmAction
                variant="outline"
                allowed={reverseAllowed}
                label={t('paymentsIdPaymentDetail.balik-pembayaran')}
                title={t('paymentsIdPaymentDetail.balik-p0', { p0: p.id })}
                description={t('paymentsIdPaymentDetail.draf-entri-pembalik-dibuat-setelah-diposti')}
                confirmLabel={t('journalIdEntryDetail.buat-draf-pembalik')}
                needReason
                onConfirm={() => fakeSave('/payments', t('paymentsIdPaymentDetail.draf-pembalik-akan-dibuat'))}
              />
            )}
          </Panel>
        </aside>
      </div>
    </>
  );
}
