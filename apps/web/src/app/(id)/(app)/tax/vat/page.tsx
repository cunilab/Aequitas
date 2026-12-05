'use client';

import Link from 'next/link';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { ConfirmAction } from '@/components/confirm';
import { useDemo } from '@/components/demo-context';
import { EntryLinesTable } from '@/components/entry-views';
import { NoDataYet, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { entryById, entries, partyById, taxDocuments, type TaxDocument } from '@/lib/demo-data';
import { date, dateTime, num, rp } from '@/lib/format';
import { cn } from '@/lib/utils';
import { basisOf, CalculationBasis } from '@/components/rule-views';
import { taxNav } from '../nav';

const isPosted = (d: TaxDocument) => entryById(d.entryId)?.status === 'posted';
const reversed = (d: TaxDocument) => entries.some((e) => e.reversalOf === d.entryId);
const vatDocs = taxDocuments.filter((d) => d.taxType === 'PPN' && d.invoicePeriod === '2026-12');
const outputDocs = vatDocs.filter((d) => d.kind === 'output_tax_invoice');
const inputDocs = vatDocs.filter((d) => d.kind === 'input_tax_invoice');
const outPosted = outputDocs.filter((d) => isPosted(d) && !reversed(d)).reduce((s, d) => s + d.tax, 0);
const inCredit = inputDocs.filter((d) => isPosted(d) && d.tracks.credit === 'creditable').reduce((s, d) => s + d.tax, 0);
const settlement = entryById('JE-2026-1206')!;

const checks = [
  { label: 'Faktur keluaran belum terbit', docs: outputDocs.filter((d) => !d.coretaxNumber), note: 'PPN tetap terutang sejak titik pajak; unggah ke Coretax paling lambat tanggal 20 bulan berikutnya.' },
  { label: 'Penyerahan belum diposting', docs: outputDocs.filter((d) => !isPosted(d)), note: 'Jurnal masih draf. PPN-nya belum masuk usulan setoran ini.' },
  { label: 'Tanggal faktur lebih lambat dari titik pajak', docs: vatDocs.filter((d) => d.taxInvoiceDate && d.taxInvoiceDate > d.taxPointDate), note: 'Faktur harus dibuat pada saat penyerahan.' },
  { label: 'Faktur ditolak DJP', docs: vatDocs.filter((d) => d.tracks.djp === 'djp_rejected'), note: '' },
  { label: 'PPN masukan tertahan', docs: inputDocs.filter((d) => d.tracks.credit === 'pending'), note: 'Tidak ikut usulan setoran sampai pengkreditan disetujui.' },
];

function DocRows({ docs }: { docs: TaxDocument[] }) {
  return (
    <>
      {docs.map((d) => {
        const excluded = !isPosted(d) || reversed(d) || (d.kind === 'input_tax_invoice' && d.tracks.credit !== 'creditable');
        return (
          <tr key={d.id} className={cn('border-b last:border-b-0', excluded && 'text-muted-foreground')}>
            <td className="py-2.5 pl-5"><Link href={`/tax/${d.id}`} className="num font-medium text-foreground hover:underline">{d.id}</Link></td>
            <td className="max-w-[24ch] truncate px-3">{partyById(d.partyId)?.name}</td>
            <td className="num px-3">{date(d.taxPointDate)}</td>
            <td className="num px-3">{d.coretaxNumber ?? '—'}</td>
            <td className="num px-3 text-right">{num(d.dpp)}</td>
            <td className="num px-3 text-right">{num(d.tax)}</td>
            <td className="pr-5">{reversed(d) ? <Pill tone="muted">Dibatalkan</Pill> : !isPosted(d) ? <Pill tone="warning">Belum diposting</Pill> : excluded ? <Pill tone="warning">Tertahan</Pill> : <Pill tone="accent">Masuk</Pill>}</td>
          </tr>
        );
      })}
    </>
  );
}

export default function VatSummaryPage() {
  const { can, fakeSave } = useDemo();
  return (
    <>
      <PageHeader title="Ringkasan PPN masa" phase={2} description="Bahan SPT Masa PPN Desember 2026 dari baris PPN yang sudah diposting. SPT tetap diisi dan dilaporkan di Coretax."
        actions={<CalculationBasis title="Ringkasan PPN masa Desember 2026" items={[basisOf('vat-ordinary', 'DPP dan PPN', 'Titik pajak, masa Desember 2026'), basisOf('vat-rounding', 'Pembulatan'), basisOf('deposit-filing', 'Tenggat setor dan lapor PPN', 'Akhir masa Desember 2026')]} />}
      />
      <SubNav items={taxNav} />
      <NoDataYet>
        <div className="space-y-6">
          <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-4">
            {[
              ['PPN keluaran', rp(outPosted)],
              ['PPN masukan dikreditkan', `−${rp(inCredit)}`],
              ['Kurang bayar', rp(outPosted - inCredit)],
              ['Disetor', `${rp(396_000)}, 30 Des`],
            ].map(([l, v]) => (
              <div key={l} className="bg-card p-5">
                <dt className="text-sm text-muted-foreground">{l}</dt>
                <dd className="num mt-1 text-lg font-semibold">{v}</dd>
              </div>
            ))}
          </dl>

          <Panel title="Pemeriksaan sebelum lapor" flush>
            <ul className="divide-y">
              {checks.map((c) => (
                <li key={c.label} className="flex gap-3 px-5 py-3.5 text-sm">
                  {c.docs.length ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <span className="font-medium">{c.label}</span>
                      <span className="num text-muted-foreground">{c.docs.length ? `${c.docs.length} dokumen` : 'tidak ada'}</span>
                    </div>
                    {c.docs.length > 0 && (
                      <p className="text-muted-foreground">
                        {c.docs.map((d, i) => <span key={d.id}>{i > 0 && ', '}<Link href={`/tax/${d.id}`} className="num text-primary hover:underline">{d.id}</Link> ({rp(d.tax)})</span>)}. {c.note}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Panel>

          {(['Faktur keluaran', 'Faktur masukan'] as const).map((title) => (
            <Panel key={title} title={title} flush>
              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th scope="col" className="py-2.5 pl-5 font-medium">Dokumen</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">{title === 'Faktur keluaran' ? 'Pembeli' : 'Penjual'}</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Titik pajak</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Nomor Coretax</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">DPP (Rp)</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">PPN (Rp)</th>
                      <th scope="col" className="py-2.5 pr-5 font-medium">Dalam setoran</th>
                    </tr>
                  </thead>
                  <tbody>
                    <DocRows docs={title === 'Faktur keluaran' ? outputDocs : inputDocs} />
                  </tbody>
                </table>
              </div>
            </Panel>
          ))}

          <Panel
            title="Usulan setoran PPN"
            description={`Disusun dan diposting Penutup Buku. ${settlement.id}, diposting ${dateTime(settlement.postedAt!)}.`}
            action={
              <ConfirmAction
                allowed={can('lock').ok ? { ok: false, reason: 'Setoran Desember sudah diposting. Penyerahan baru (FK-2026-0002) perlu usulan tambahan setelah jurnalnya diposting.' } : can('lock')}
                label="Posting usulan setoran"
                title="Posting usulan setoran PPN?"
                description="Saldo PPN keluaran dan PPN masukan masa ini dipindah ke kas. Entri tidak bisa diubah setelah diposting."
                confirmLabel="Posting setoran"
                onConfirm={() => fakeSave('/tax/vat', 'Usulan setoran akan diposting.')}
              />
            }
            flush
          >
            <EntryLinesTable entry={settlement} />
          </Panel>
        </div>
      </NoDataYet>
    </>
  );
}
