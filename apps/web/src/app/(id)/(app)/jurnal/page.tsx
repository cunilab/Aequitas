'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Search, SearchX } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDemo } from '@/components/demo-context';
import { EmptyState, EntryStatus, LinkButton, NoDataYet, PageHeader } from '@/components/kit';
import { entries, entryTotal, partyById } from '@/lib/demo-data';
import { date, num } from '@/lib/format';
import { cn } from '@/lib/utils';

const SOURCE: Record<string, string> = {
  manual: 'Jurnal umum',
  faktur_penjualan: 'Faktur penjualan',
  tagihan_pembelian: 'Tagihan pembelian',
  pembayaran: 'Pembayaran',
  setoran_ppn: 'Setoran PPN',
  pembalikan: 'Pembalikan',
};

const FILTERS = [
  { id: 'semua', label: 'Semua' },
  { id: 'draft', label: 'Draf' },
  { id: 'posted', label: 'Diposting' },
] as const;

export default function JournalListPage() {
  const { can } = useDemo();
  const [status, setStatus] = useState<(typeof FILTERS)[number]['id']>('semua');
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const rows = entries.filter(
    (e) =>
      (status === 'semua' || e.status === status) &&
      (!query || [e.id, e.memo, partyById(e.partyId)?.name ?? ''].some((t) => t.toLowerCase().includes(query))),
  );

  return (
    <>
      <PageHeader
        title="Jurnal"
        description="Semua entri periode Desember 2026. Entri yang sudah diposting tidak pernah diubah; koreksi dibuat sebagai entri pembalik."
        actions={can('draft').ok ? <LinkButton href="/jurnal/baru">Buat jurnal</LinkButton> : undefined}
      />
      <NoDataYet>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Saring status" className="inline-flex rounded-md border bg-card p-0.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={status === f.id}
                onClick={() => setStatus(f.id)}
                className={cn('rounded-[5px] px-3 py-1.5 text-sm text-muted-foreground', status === f.id && 'bg-secondary font-medium text-foreground')}
              >
                {f.label}
                <span className="num ml-1.5 text-xs text-muted-foreground">
                  {f.id === 'semua' ? entries.length : entries.filter((e) => e.status === f.id).length}
                </span>
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <label htmlFor="cari" className="sr-only">Cari jurnal</label>
            <Input id="cari" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nomor, keterangan, pihak" className="h-9 bg-card pl-8" />
          </div>
        </div>

        <div className="rounded-lg border bg-card">
          {rows.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Tidak ada jurnal yang cocok"
              action={<Button variant="outline" onClick={() => { setQ(''); setStatus('semua'); }}>Hapus filter</Button>}
            >
              Tidak ada entri dengan kata “{q}” pada filter ini. Periksa ejaan atau hapus filter.
            </EmptyState>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28 pl-5">Tanggal</TableHead>
                  <TableHead className="w-44">Nomor</TableHead>
                  <TableHead>Keterangan</TableHead>
                  <TableHead className="hidden md:table-cell">Sumber</TableHead>
                  <TableHead className="w-28">Status</TableHead>
                  <TableHead className="pr-5 text-right">Jumlah (Rp)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((e) => (
                  <TableRow key={e.id} className="relative">
                    <TableCell className="num pl-5 text-muted-foreground">{date(e.date)}</TableCell>
                    <TableCell className="num">
                      <Link href={`/jurnal/${e.id}`} className="font-medium after:absolute after:inset-0 hover:underline">
                        {e.id}
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-[36ch] truncate">
                      {e.memo}
                      {e.partyId && <span className="block truncate text-xs text-muted-foreground">{partyById(e.partyId)?.name}</span>}
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">{SOURCE[e.source]}</TableCell>
                    <TableCell><EntryStatus status={e.status} /></TableCell>
                    <TableCell className="num pr-5 text-right font-medium">{num(entryTotal(e))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          {rows.length} dari {entries.length} entri. Total debit entri diposting: Rp {num(entries.filter((e) => e.status === 'posted').reduce((a, e) => a + entryTotal(e), 0))}.
        </p>
      </NoDataYet>
    </>
  );
}
