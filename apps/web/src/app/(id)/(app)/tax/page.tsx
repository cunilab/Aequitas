'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertTriangle, FileSearch } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState, NoDataYet, PageHeader, Panel, SubNav } from '@/components/kit';
import { taxNav } from './nav';
import { partyById, taxDocuments, type TaxDocument } from '@/lib/demo-data';
import { date, num, rp } from '@/lib/format';
import { cn } from '@/lib/utils';
import { CreditBadge, DjpBadge, KIND_LABEL, ReportBadge, ReviewBadge } from './tracks';

const FILTERS: { id: string; label: string; match: (d: TaxDocument) => boolean }[] = [
  { id: 'all', label: 'Semua', match: () => true },
  { id: 'output', label: 'Faktur keluaran', match: (d) => d.kind === 'output_tax_invoice' },
  { id: 'input', label: 'Faktur masukan', match: (d) => d.kind === 'input_tax_invoice' },
  { id: 'withholding-slip', label: 'Bukti potong', match: (d) => d.kind.startsWith('withholding-slip') },
  { id: 'batal', label: 'Dibatalkan', match: (d) => d.tracks.djp === 'cancelled' },
];

const out = taxDocuments.filter((d) => d.kind === 'output_tax_invoice' && d.tracks.djp === 'djp_approved').reduce((s, d) => s + d.tax, 0);
const inCredit = taxDocuments.filter((d) => d.tracks.credit === 'creditable').reduce((s, d) => s + d.tax, 0);
const flagged = taxDocuments.filter((d) => d.flag);

export default function TaxPage() {
  const [filter, setFilter] = useState('all');
  const rows = taxDocuments.filter(FILTERS.find((f) => f.id === filter)!.match);

  return (
    <>
      <PageHeader
        title="Pajak"
        phase={2}
        description="Dokumen pajak masa Desember 2026. Setiap dokumen punya empat jalur status: tinjauan internal, Coretax, pengkreditan, dan pelaporan."
      />
      <SubNav items={taxNav} />
      <NoDataYet>
        <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Panel title="PPN masa Desember 2026">
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">PPN keluaran (titik pajak Desember)</dt><dd className="num">{rp(out)}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">PPN masukan dikreditkan</dt><dd className="num">−{rp(inCredit)}</dd></div>
              <div className="flex justify-between gap-4 border-t pt-2.5 font-semibold"><dt>Kurang bayar, sudah disetor 30 Des</dt><dd className="num">{rp(out - inCredit)}</dd></div>
            </dl>
          </Panel>
          <Panel title={`Perlu ditindaklanjuti (${flagged.length})`} flush>
            <ul className="divide-y">
              {flagged.map((d) => (
                <li key={d.id} className="flex gap-3 px-5 py-3.5 text-sm">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                  <div>
                    <Link href={`/tax/${d.id}`} className="num font-medium hover:underline">{d.id}</Link>
                    <p className="text-muted-foreground">{d.flag}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        <div role="group" aria-label="Saring jenis dokumen" className="mb-4 inline-flex flex-wrap rounded-md border bg-card p-0.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn('rounded-[5px] px-3 py-1.5 text-sm text-muted-foreground', filter === f.id && 'bg-secondary font-medium text-foreground')}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="rounded-lg border bg-card">
          {rows.length === 0 ? (
            <EmptyState icon={FileSearch} title="Tidak ada dokumen pada filter ini">
              Dokumen pajak muncul di sini setelah faktur, tagihan atau pembayaran terkait disusun.
            </EmptyState>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Dokumen</TableHead>
                  <TableHead>Pihak</TableHead>
                  <TableHead>Titik pajak</TableHead>
                  <TableHead className="text-right">Pajak (Rp)</TableHead>
                  <TableHead>Tinjauan</TableHead>
                  <TableHead>Coretax</TableHead>
                  <TableHead>Kredit</TableHead>
                  <TableHead className="pr-5">Pelaporan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((d) => (
                  <TableRow key={d.id} className="relative">
                    <TableCell className="pl-5">
                      <Link href={`/tax/${d.id}`} className="num font-medium after:absolute after:inset-0 hover:underline">{d.id}</Link>
                      <span className="block text-xs text-muted-foreground">{KIND_LABEL[d.kind]}, {d.taxType}</span>
                    </TableCell>
                    <TableCell className="max-w-[22ch] truncate">{partyById(d.partyId)?.name}</TableCell>
                    <TableCell className="num text-muted-foreground">{date(d.taxPointDate)}</TableCell>
                    <TableCell className="num text-right font-medium">
                      {d.flag && <AlertTriangle className="mr-1.5 inline size-3.5 align-[-2px] text-warning" aria-label="Perlu tindak lanjut" />}
                      {num(d.tax)}
                    </TableCell>
                    <TableCell><ReviewBadge doc={d} /></TableCell>
                    <TableCell><DjpBadge doc={d} /></TableCell>
                    <TableCell><CreditBadge doc={d} /></TableCell>
                    <TableCell className="pr-5"><ReportBadge doc={d} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </NoDataYet>
    </>
  );
}
