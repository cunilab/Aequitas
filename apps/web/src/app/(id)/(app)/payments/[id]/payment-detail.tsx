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

export function PaymentDetail({ id }: { id: string }) {
  const { can, canDiscard, recordPost, fakeSave, periodLocked, actorId } = useDemo();
  const p = paymentById(id)!;
  const party = partyById(p.partyId)!;
  const entry = entryById(p.entryId)!;
  const slip = p.taxDocId ? taxDocById(p.taxDocId) : undefined;
  const inbound = p.direction === 'in';
  const reverseAllowed = !can('draft').ok ? can('draft') : periodLocked ? { ok: false, reason: 'Periode terkunci. Pembalikan harus diposting di periode terbuka.' } : { ok: true };

  return (
    <>
      <PageHeader
        back={{ href: '/payments', label: 'Pembayaran' }}
        title={p.id}
        description={`${inbound ? 'Diterima dari' : 'Dibayar kepada'} ${party.name}`}
        actions={
          <>
            <HistoryButton
              record={`Pembayaran ${p.id}`}
              versions={simpleHistory(
                `payment:${p.id}`,
                { Tanggal: date(p.date), Pihak: party.name, 'Kas diterima/dibayar': rp(p.cash), Dipotong: rp(p.withheld), Alokasi: p.allocations.map((a) => a.invoiceId).join(', '), Status: 'Draf' },
                { at: entry.draftedAt, by: actorById(entry.draftedBy).name, action: 'Draf dibuat' },
                entry.postedBy ? [{ at: entry.postedAt!, by: actorById(entry.postedBy).name, action: 'Diposting', set: { Status: 'Diposting' } }] : [],
              )}
              restore={p.status === 'draft' ? can('draft') : RESTORE_POSTED}
              onRestore={(m) => fakeSave(undefined, m)}
            />
            {p.status === 'posted' ? <Pill tone="accent">Diposting</Pill> : <Pill tone="warning">Draf</Pill>}
          </>
        }
      />
      {p.status === 'draft' && (
        <Notice tone="info" icon={Info} className="mb-6">
          Setelah diposting, {p.allocations.map((a) => a.invoiceId).join(', ')} akan lunas. Pendapatan tidak bertambah: pembayaran hanya memindahkan piutang ke kas dan PPh dibayar dimuka.
        </Notice>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <Panel>
            <Facts
              items={[
                { label: 'Pihak', value: <Link href={`/contacts/${party.id}`} className="text-primary hover:underline">{party.name}</Link> },
                { label: 'Tanggal', value: <span className="num">{date(p.date)}</span> },
                { label: 'Akun kas', value: `${p.cashAccount} ${accountByCode(p.cashAccount).name}` },
                { label: 'Kas', value: <span className="num">{rp(p.cash)}</span> },
                { label: p.withholdingType ? `${p.withholdingType} dipotong` : 'Pajak dipotong', value: <span className="num">{rp(p.withheld)}</span> },
                { label: 'Dilunasi', value: <span className="num font-semibold">{rp(p.cash + p.withheld)}</span> },
              ]}
            />
          </Panel>
          <Panel title="Alokasi" flush>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2.5 pl-5 font-medium">Dokumen</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Total dokumen (Rp)</th>
                  <th scope="col" className="py-2.5 pr-5 text-right font-medium">Dialokasikan (Rp)</th>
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
          <Panel title="Jurnal terkait" description={entry.id} flush>
            <EntryLinesTable entry={entry} />
          </Panel>
        </div>
        <aside className="space-y-6">
          {slip && (
            <Panel title={inbound ? 'Bukti potong diterima' : 'Bukti potong dibuat'}>
              <div className="space-y-2 text-sm">
                <Link href={`/tax/${slip.id}`} className="num block font-medium text-primary hover:underline">{slip.id}</Link>
                <div><DjpBadge doc={slip} /></div>
                <p className="text-xs text-muted-foreground">
                  {slip.taxType} {rp(slip.tax)} atas {rp(slip.dpp)}. {slip.coretaxNumber ? `Nomor Coretax ${slip.coretaxNumber}.` : 'Nomor belum dicatat.'}
                </p>
              </div>
            </Panel>
          )}
          <Panel title="Tindakan">
            {p.status === 'draft' ? (
              <div className="space-y-3">
                <ConfirmAction
                  allowed={can('post', entry)}
                  label="Posting pembayaran"
                  title={`Posting ${p.id}?`}
                  description={`Kas ${rp(p.cash)} dan ${p.withholdingType ?? 'tax'} ${rp(p.withheld)} melunasi ${rp(p.cash + p.withheld)}. Setelah diposting, pembayaran tidak bisa diubah.${entry.draftedBy === actorId ? ' Anda memposting draf sendiri (persetujuan sendiri aktif): alasan wajib dan ditandai di jejak audit.' : ''}`}
                  confirmLabel="Posting"
                  needReason={entry.draftedBy === actorId}
                  onConfirm={(reason) => { recordPost(entry, reason); fakeSave('/payments', `${p.id} akan diposting.`); }}
                />
                <ConfirmAction variant="outline" allowed={canDiscard(entry.draftedBy)} label="Buang draf" title="Buang draf pembayaran?" description="Draf berstatus dibuang, tanpa efek ke buku besar. Semua versinya tetap tersimpan di Riwayat dan jejak audit." confirmLabel="Buang draf" needReason onConfirm={() => fakeSave('/payments', 'Draf akan dibuang.')} />
              </div>
            ) : (
              <ConfirmAction
                variant="outline"
                allowed={reverseAllowed}
                label="Balik pembayaran"
                title={`Balik ${p.id}?`}
                description="Draf entri pembalik dibuat. Setelah diposting, dokumen yang dilunasi kembali terbuka."
                confirmLabel="Buat draf pembalik"
                needReason
                onConfirm={() => fakeSave('/payments', 'Draf pembalik akan dibuat.')}
              />
            )}
          </Panel>
        </aside>
      </div>
    </>
  );
}
