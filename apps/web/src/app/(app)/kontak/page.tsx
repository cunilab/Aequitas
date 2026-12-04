'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Search, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDemo } from '@/components/demo-context';
import { EmptyState, LinkButton, NoDataYet, PageHeader, Pill, Segmented } from '@/components/kit';
import { parties, partyBalance } from '@/lib/demo-data';
import { num } from '@/lib/format';
import { KIND_LABEL } from './labels';

const trading = parties.filter((p) => p.kind !== 'lainnya');

type Filter = 'semua' | 'pelanggan' | 'pemasok';
const isCustomer = (k: string) => k === 'pelanggan' || k === 'keduanya';
const isVendor = (k: string) => k === 'pemasok' || k === 'keduanya';

export default function ContactsPage() {
  const { can } = useDemo();
  const [filter, setFilter] = useState<Filter>('semua');
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const rows = trading.filter(
    (p) =>
      (filter === 'semua' || (filter === 'pelanggan' ? isCustomer(p.kind) : isVendor(p.kind))) &&
      (!query || [p.name, p.npwp, p.nik ?? ''].some((t) => t.toLowerCase().includes(query))),
  );

  return (
    <>
      <PageHeader
        title="Kontak"
        description="Pelanggan dan pemasok. NPWP dan NITKU disimpan persis seperti yang diketik dan dipakai di faktur serta bukti potong."
        actions={can('draft').ok ? <LinkButton href="/kontak/baru">Tambah kontak</LinkButton> : undefined}
      />
      <NoDataYet>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Segmented
            label="Saring jenis kontak"
            value={filter}
            onChange={setFilter}
            options={[
              { id: 'semua', label: 'Semua', count: trading.length },
              { id: 'pelanggan', label: 'Pelanggan', count: trading.filter((p) => isCustomer(p.kind)).length },
              { id: 'pemasok', label: 'Pemasok', count: trading.filter((p) => isVendor(p.kind)).length },
            ]}
          />
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <label htmlFor="cari-kontak" className="sr-only">Cari kontak</label>
            <Input id="cari-kontak" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama, NPWP atau NIK" className="h-9 bg-card pl-8" />
          </div>
        </div>
        <div className="rounded-lg border bg-card">
          {rows.length === 0 ? (
            <EmptyState icon={SearchX} title="Tidak ada kontak yang cocok" action={<Button variant="outline" onClick={() => { setQ(''); setFilter('semua'); }}>Hapus filter</Button>}>
              Tidak ada kontak dengan kata “{q}”. Periksa ejaan atau tambahkan kontak baru.
            </EmptyState>
          ) : (
            <div className="relative overflow-x-auto">
              <Table className="min-w-[720px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">Nama</TableHead>
                    <TableHead>Jenis</TableHead>
                    <TableHead>NPWP / NIK</TableHead>
                    <TableHead>PKP</TableHead>
                    <TableHead className="text-right">Piutang (Rp)</TableHead>
                    <TableHead className="pr-5 text-right">Utang (Rp)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((p) => {
                    const b = partyBalance(p.id);
                    return (
                      <TableRow key={p.id} className="relative">
                        <TableCell className="pl-5">
                          <Link href={`/kontak/${p.id}`} className="font-medium after:absolute after:inset-0 hover:underline">{p.name}</Link>
                          <span className="block max-w-[38ch] truncate text-xs text-muted-foreground">{p.address}</span>
                        </TableCell>
                        <TableCell className="text-muted-foreground">{KIND_LABEL[p.kind]}</TableCell>
                        <TableCell className="num">{p.nik ? <>NIK {p.nik}</> : p.npwp}</TableCell>
                        <TableCell>{p.pkp ? <Pill tone="accent">PKP</Pill> : <Pill tone="muted">Bukan PKP</Pill>}</TableCell>
                        <TableCell className="num text-right">{b.receivable ? num(b.receivable) : '—'}</TableCell>
                        <TableCell className="num pr-5 text-right">{b.payable ? num(b.payable) : '—'}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </NoDataYet>
    </>
  );
}
