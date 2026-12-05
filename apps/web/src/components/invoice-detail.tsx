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

export function InvoiceDetail({ id }: { id: string }) {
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
      ? { ok: false, reason: 'Ada pembayaran diposting untuk dokumen ini. Balik pembayarannya dulu sebelum membatalkan.' }
      : { ok: true };

  return (
    <>
      <PageHeader
        back={{ href: base, label: sale ? 'Penjualan' : 'Pembelian' }}
        phase={sale ? undefined : 2}
        title={inv.id}
        description={`${sale ? 'Faktur penjualan' : 'Tagihan pembelian'} ${sale ? 'kepada' : 'dari'} ${party.name}`}
        actions={
          <>
            <HistoryButton
              record={`${sale ? 'Faktur penjualan' : 'Tagihan pembelian'} ${inv.id}`}
              versions={simpleHistory(
                `invoice:${inv.id}`,
                { Tanggal: date(inv.date), 'Jatuh tempo': date(inv.dueDate), Uraian: inv.description, Total: rp(inv.total), Status: 'Draf' },
                { at: entry.draftedAt, by: actorById(entry.draftedBy).name, action: 'Draf dibuat' },
                [
                  ...(entry.postedBy ? [{ at: entry.postedAt!, by: actorById(entry.postedBy).name, action: 'Diposting', set: { Status: 'Diposting' } }] : []),
                  ...(status === 'voided' ? [{ at: '2026-12-19T09:15', by: 'Budi Santoso', action: 'Dibatalkan', reason: inv.voidReason, set: { Status: `Dibatalkan, dibalik ${inv.reversedBy}` } }] : []),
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
          Dibatalkan dengan entri pembalik <Link href={`/journal/${inv.reversedBy}`} className="num font-medium underline">{inv.reversedBy}</Link>. Alasan: {inv.voidReason}. Entri asli tetap tercatat; pendapatan dan PPN-nya bernilai nol setelah dibalik.
        </Notice>
      )}
      {status === 'draft' && sale && (
        <Notice tone="info" icon={Info} className="mb-6">
          Memposting faktur ini mengakui pendapatan {rp(inv.subtotal)} dan PPN keluaran {rp(inv.vat)} pada {date(inv.date)}. Pembayaran nanti tidak menambah pendapatan lagi.
        </Notice>
      )}
      {tax?.flag && (
        <Notice icon={AlertTriangle} className="mb-6">
          {tax.flag} <Link href={`/tax/${tax.id}`} className="font-medium underline">Buka dokumen pajak</Link>
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <Panel>
            <Facts
              items={[
                { label: sale ? 'Pelanggan' : 'Pemasok', value: <Link href={`/contacts/${party.id}`} className="text-primary hover:underline">{party.name}</Link> },
                { label: 'NPWP', value: <span className="num">{party.npwp}</span> },
                { label: sale ? 'Tanggal penyerahan' : 'Tanggal tagihan', value: <span className="num">{date(inv.date)}</span> },
                { label: 'Jatuh tempo', value: <span className="num">{date(inv.dueDate)}</span> },
                ...(inv.reference ? [{ label: 'Nomor dari pemasok', value: <span className="num">{inv.reference}</span> }] : []),
                { label: 'Jurnal', value: <Link href={`/journal/${entry.id}`} className="num text-primary hover:underline">{entry.id}</Link> },
              ]}
            />
          </Panel>

          <Panel title="Rincian" flush>
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2.5 pl-5 font-medium">Uraian</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Harga jual (Rp)</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">DPP 11/12 (Rp)</th>
                    <th scope="col" className="py-2.5 pr-5 text-right font-medium">PPN 12% (Rp)</th>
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
                    <td className="py-3 pl-5" colSpan={3}>Total {sale ? 'piutang' : 'utang'}</td>
                    <td className="num py-3 pr-5 text-right">{num(inv.total)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Panel>

          <Panel title="Jurnal terkait" description={`${entry.id}, ${entry.status === 'posted' ? 'diposting' : 'draf'}`} flush>
            <EntryLinesTable entry={entry} />
          </Panel>

          <Panel title="Pembayaran" flush action={sale && ['posted', 'partial'].includes(status) && can('draft').ok ? <LinkButton variant="outline" href="/payments/receive" className="h-8">Terima pembayaran</LinkButton> : !sale && ['posted', 'partial'].includes(status) && can('draft').ok ? <LinkButton variant="outline" href="/payments/pay" className="h-8">Bayar tagihan</LinkButton> : undefined}>
            {pays.length ? <PaymentTable rows={pays} showParty={false} /> : <p className="px-5 py-6 text-center text-sm text-muted-foreground">Belum ada pembayaran untuk dokumen ini.</p>}
          </Panel>
        </div>

        <aside className="space-y-6">
          <Panel title="Pelunasan">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Total</dt><dd className="num">{rp(inv.total)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Dilunasi (kas + potongan)</dt><dd className="num">{rp(settled)}</dd></div>
              <div className="flex justify-between gap-3 border-t pt-2 font-semibold"><dt>Sisa</dt><dd className="num">{rp(status === 'voided' || status === 'draft' ? 0 : inv.total - settled)}</dd></div>
            </dl>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`Dilunasi ${Math.round((settled / inv.total) * 100)} persen`}>
              <div className="h-full bg-primary" style={{ width: `${(settled / inv.total) * 100}%` }} />
            </div>
            {pays.some((p) => p.status === 'draft') && <p className="mt-3 text-xs text-muted-foreground">Ada pembayaran draf. Pelunasan dihitung setelah pembayaran diposting.</p>}
          </Panel>

          {tax && (
            <Panel title={sale ? 'Faktur pajak' : 'Faktur masukan'}>
              <div className="space-y-3 text-sm">
                <Link href={`/tax/${tax.id}`} className="num block font-medium text-primary hover:underline">{tax.id}</Link>
                <div className="flex flex-wrap gap-2"><DjpBadge doc={tax} />{!sale && <CreditBadge doc={tax} />}</div>
                <p className="text-xs text-muted-foreground">
                  {tax.coretaxNumber ? `Nomor Coretax ${tax.coretaxNumber}.` : 'Nomor faktur belum dicatat dari Coretax.'} Status Coretax tidak menghalangi posting jurnal.
                  {!sale && ` Batas pengkreditan: ${period('2027-03')}.`}
                </p>
              </div>
            </Panel>
          )}

          <Panel title="Tindakan">
            {status === 'draft' ? (
              <div className="space-y-3">
                <ConfirmAction
                  allowed={can('post', entry)}
                  label={sale ? 'Posting faktur' : 'Posting tagihan'}
                  title={`Posting ${inv.id}?`}
                  description={(sale ? `Pendapatan ${rp(inv.subtotal)} dan PPN keluaran ${rp(inv.vat)} diakui pada ${date(inv.date)}. Setelah diposting, faktur tidak bisa diubah; koreksi hanya dengan membatalkannya.` : `Utang ${rp(inv.total)} dicatat. Setelah diposting, tagihan tidak bisa diubah.`) + (entry.draftedBy === actorId ? ' Anda memposting draf sendiri (persetujuan sendiri aktif): alasan wajib dan ditandai di jejak audit.' : '')}
                  confirmLabel="Posting"
                  needReason={entry.draftedBy === actorId}
                  onConfirm={(reason) => { recordPost(entry, reason); fakeSave(base, `${inv.id} dan jurnal ${entry.id} akan diposting.`); }}
                />
                <ConfirmAction
                  variant="outline"
                  allowed={canDiscard(entry.draftedBy)}
                  label="Buang draf"
                  title="Buang draf ini?"
                  description="Draf berstatus dibuang: tidak muncul di daftar dan laporan, tanpa efek ke buku besar. Semua versinya tetap tersimpan di Riwayat dan jejak audit."
                  confirmLabel="Buang draf"
                  needReason
                  onConfirm={() => fakeSave(base, 'Draf akan dibuang.')}
                />
              </div>
            ) : status === 'voided' ? (
              <p className="text-sm text-muted-foreground">Dokumen dibatalkan. Tidak ada tindakan lain.</p>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">Dokumen diposting bersifat tetap. Pembatalan membuat entri pembalik dan tidak menghapus apa pun.</p>
                <ConfirmAction
                  variant="destructive"
                  allowed={voidAllowed}
                  label={sale ? 'Batalkan faktur' : 'Batalkan tagihan'}
                  title={`Batalkan ${inv.id}?`}
                  description={`Draf entri pembalik untuk ${entry.id} akan dibuat dan harus diposting Peninjau. ${sale ? 'Batalkan juga faktur pajaknya di Coretax, lalu catat statusnya di menu Pajak.' : ''}`}
                  confirmLabel="Buat pembalik"
                  needReason
                  onConfirm={() => fakeSave(base, `Draf pembalik ${entry.id} akan dibuat.`)}
                />
              </div>
            )}
          </Panel>
        </aside>
      </div>
    </>
  );
}
