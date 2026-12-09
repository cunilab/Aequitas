'use client';

import Link from 'next/link';
import { AlertTriangle, Info } from 'lucide-react';
import { ConfirmAction } from './confirm';
import { useDemo } from './demo-context';
import { invoiceStatus, PaymentTable } from './doc-views';
import { EntryLinesTable } from './entry-views';
import { HistoryButton, RESTORE_POSTED } from './history';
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
      ? { ok: false, reason: t('invoiceDetail.ada-pembayaran-diposting-untuk-dokumen-ini') }
      : { ok: true };

  return (
    <>
      <PageHeader
        back={{ href: base, label: sale ? t('appShell.navSales') : t('appShell.navPurchases') }}
        phase={sale ? undefined : 2}
        title={inv.id}
        description={`${sale ? t('invoiceDetail.faktur-penjualan') : t('invoiceDetail.tagihan-pembelian')} ${sale ? t('invoiceDetail.kepada') : t('accountViews.dari')} ${party.name}`}
        actions={
          <>
            <HistoryButton
              record={`${sale ? t('invoiceDetail.faktur-penjualan') : t('invoiceDetail.tagihan-pembelian')} ${inv.id}`}
              versions={simpleHistory(
                `invoice:${inv.id}`,
                { Tanggal: fmt.date(inv.date), [t('docViews.jatuh-tempo')]: fmt.date(inv.dueDate), Uraian: inv.description, Total: rp(inv.total), Status: t('docViews.draf') },
                { at: entry.draftedAt, by: actorById(entry.draftedBy).name, action: 'Draf dibuat' },
                [
                  ...(entry.postedBy ? [{ at: entry.postedAt!, by: actorById(entry.postedBy).name, action: 'Diposting', set: { Status: t('docViews.diposting') } }] : []),
                  ...(status === 'voided' ? [{ at: '2026-12-19T09:15', by: 'Budi Santoso', action: 'Dibatalkan', reason: inv.voidReason, set: { Status: t('invoiceDetail.dibatalkan-dibalik-p0', { p0: inv.reversedBy ?? '' }) } }] : []),
                ],
              )}
              restore={inv.status === 'draft' ? can('draft') : RESTORE_POSTED}
              onRestore={(m) => fakeSave(undefined, m)}
            />
            <DocStatusPill status={status} />
          </>
        }
      />

      {status === 'voided' && (
        <Notice tone="info" icon={Info} className="mb-6">
          {t('invoiceDetail.dibatalkan-dengan-entri-pembalik')} <Link href={`/journal/${inv.reversedBy}`} className="num font-medium underline">{inv.reversedBy}</Link>{t('invoiceDetail.alasan')} {inv.voidReason}{t('invoiceDetail.entri-asli-tetap-tercatat-pendapatan-dan-p')} </Notice>
      )}
      {status === 'draft' && sale && (
        <Notice tone="info" icon={Info} className="mb-6">
          {t('invoiceDetail.memposting-faktur-ini-mengakui-pendapatan')} {rp(inv.subtotal)} {t('invoiceDetail.dan-ppn-keluaran')} {rp(inv.vat)} {t('invoiceDetail.pada')} {fmt.date(inv.date)}{t('invoiceDetail.pembayaran-nanti-tidak-menambah-pendapatan')} </Notice>
      )}
      {tax?.flag && (
        <Notice icon={AlertTriangle} className="mb-6">
          {tax.flag && uiText(t, tax.flag)} <Link href={`/tax/${tax.id}`} className="font-medium underline">{t('invoiceDetail.buka-dokumen-pajak')}</Link>
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <Panel>
            <Facts
              items={[
                { label: sale ? t('admin.pelanggan') : t('docViews.pemasok'), value: <Link href={`/contacts/${party.id}`} className="text-primary hover:underline">{party.name}</Link> },
                { label: 'NPWP', value: <span className="num">{party.npwp}</span> },
                { label: sale ? 'Tanggal penyerahan' : t('purchasesNew.tanggal-tagihan'), value: <span className="num">{fmt.date(inv.date)}</span> },
                { label: t('docViews.jatuh-tempo'), value: <span className="num">{fmt.date(inv.dueDate)}</span> },
                ...(inv.reference ? [{ label: t('invoiceDetail.nomor-dari-pemasok'), value: <span className="num">{inv.reference}</span> }] : []),
                { label: t('appShell.navJournal'), value: <Link href={`/journal/${entry.id}`} className="num text-primary hover:underline">{entry.id}</Link> },
              ]}
            />
          </Panel>

          <Panel title={t('invoiceDetail.rincian')} flush>
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2.5 pl-5 font-medium">{t('invoiceDetail.uraian')}</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">{t('invoiceDetail.harga-jual-rp')}</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">{t('invoiceDetail.dpp-11-12-rp')}</th>
                    <th scope="col" className="py-2.5 pr-5 text-right font-medium">{t('invoiceDetail.ppn-12-rp')}</th>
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

          <Panel title={t('invoiceDetail.jurnal-terkait')} description={`${entry.id}, ${entry.status === 'posted' ? t('kit.diposting') : t('kit.draf')}`} flush>
            <EntryLinesTable entry={entry} />
          </Panel>

          <Panel title={t('invoiceDetail.pembayaran')} flush action={sale && ['posted', 'partial'].includes(status) && can('draft').ok ? <LinkButton variant="outline" href="/payments/receive" className="h-8">{t('invoiceDetail.terima-pembayaran')}</LinkButton> : !sale && ['posted', 'partial'].includes(status) && can('draft').ok ? <LinkButton variant="outline" href="/payments/pay" className="h-8">{t('invoiceDetail.bayar-tagihan')}</LinkButton> : undefined}>
            {pays.length ? <PaymentTable rows={pays} showParty={false} /> : <p className="px-5 py-6 text-center text-sm text-muted-foreground">{t('invoiceDetail.belum-ada-pembayaran-untuk-dokumen-ini')}</p>}
          </Panel>
        </div>

        <aside className="space-y-6">
          <Panel title={t('invoiceDetail.pelunasan')}>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t('invoiceDetail.total')}</dt><dd className="num">{rp(inv.total)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t('invoiceDetail.dilunasi-kas-potongan')}</dt><dd className="num">{rp(settled)}</dd></div>
              <div className="flex justify-between gap-3 border-t pt-2 font-semibold"><dt>{t('invoiceDetail.sisa')}</dt><dd className="num">{rp(status === 'voided' || status === 'draft' ? 0 : inv.total - settled)}</dd></div>
            </dl>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={t('invoiceDetail.dilunasi-p0-persen', { p0: Math.round((settled / inv.total) * 100) })}>
              <div className="h-full bg-primary" style={{ width: `${(settled / inv.total) * 100}%` }} />
            </div>
            {pays.some((p) => p.status === 'draft') && <p className="mt-3 text-xs text-muted-foreground">{t('invoiceDetail.ada-pembayaran-draf-pelunasan-dihitung-set')}</p>}
          </Panel>

          {tax && (
            <Panel title={sale ? t('invoiceDetail.faktur-pajak') : t('invoiceDetail.faktur-masukan')}>
              <div className="space-y-3 text-sm">
                <Link href={`/tax/${tax.id}`} className="num block font-medium text-primary hover:underline">{tax.id}</Link>
                <div className="flex flex-wrap gap-2"><DjpBadge doc={tax} />{!sale && <CreditBadge doc={tax} />}</div>
                <p className="text-xs text-muted-foreground">
                  {tax.coretaxNumber ? t('invoiceDetail.nomor-coretax-p0', { p0: tax.coretaxNumber }) : t('invoiceDetail.nomor-faktur-belum-dicatat-dari-coretax')} {t('invoiceDetail.status-coretax-tidak-menghalangi-posting-j')} {!sale && t('invoiceDetail.batas-pengkreditan-p0', { p0: fmt.period('2027-03') })}
                </p>
              </div>
            </Panel>
          )}

          <Panel title={t('invoiceDetail.tindakan')}>
            {status === 'draft' ? (
              <div className="space-y-3">
                <ConfirmAction
                  allowed={can('post', entry)}
                  label={sale ? t('invoiceDetail.posting-faktur') : t('invoiceDetail.posting-tagihan')}
                  title={t('invoiceDetail.posting-p0', { p0: inv.id })}
                  description={(sale ? t('invoiceDetail.pendapatan-p0-dan-ppn-keluaran-p1-diakui', { p0: rp(inv.subtotal), p1: rp(inv.vat), p2: fmt.date(inv.date) }) : t('invoiceDetail.utang-p0-dicatat-setelah-diposting-tagih', { p0: rp(inv.total) })) + (entry.draftedBy === actorId ? t('invoiceDetail.anda-memposting-draf-sendiri-persetujuan-s') : '')}
                  confirmLabel={t('dashboard.posting')}
                  needReason={entry.draftedBy === actorId}
                  onConfirm={(reason) => { recordPost(entry, reason); fakeSave(base, t('invoiceDetail.p0-dan-jurnal-p1-akan-diposting', { p0: inv.id, p1: entry.id })); }}
                />
                <ConfirmAction
                  variant="outline"
                  allowed={canDiscard(entry.draftedBy)}
                  label={t('invoiceDetail.buang-draf')}
                  title={t('invoiceDetail.buang-draf-ini')}
                  description={t('invoiceDetail.draf-berstatus-dibuang-tidak-muncul-di-daf')}
                  confirmLabel={t('invoiceDetail.buang-draf')}
                  needReason
                  onConfirm={() => fakeSave(base, t('paymentsIdPaymentDetail.draf-akan-dibuang'))}
                />
              </div>
            ) : status === 'voided' ? (
              <p className="text-sm text-muted-foreground">{t('invoiceDetail.dokumen-dibatalkan-tidak-ada-tindakan-lain')}</p>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">{t('invoiceDetail.dokumen-diposting-bersifat-tetap-pembatala')}</p>
                <ConfirmAction
                  variant="destructive"
                  allowed={voidAllowed}
                  label={sale ? t('invoiceDetail.batalkan-faktur') : t('invoiceDetail.batalkan-tagihan')}
                  title={t('invoiceDetail.batalkan-p0', { p0: inv.id })}
                  description={t('invoiceDetail.draf-entri-pembalik-untuk-p0-akan-dibuat', { p0: entry.id, p1: sale ? t('invoiceDetail.batalkan-juga-faktur-pajaknya-di-coretax-l') : '' })}
                  confirmLabel={t('invoiceDetail.buat-pembalik')}
                  needReason
                  onConfirm={() => fakeSave(base, t('invoiceDetail.draf-pembalik-p0-akan-dibuat', { p0: entry.id }))}
                />
              </div>
            )}
          </Panel>
        </aside>
      </div>
    </>
  );
}
