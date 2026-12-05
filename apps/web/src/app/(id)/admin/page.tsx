'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SubscriptionPill } from '@/components/account-views';
import { LinkButton, PageHeader, Segmented } from '@/components/kit';
import { customers, SUBSCRIPTION_LABEL, type Subscription } from '@/lib/demo-data';
import { seatsUsed, useStore } from '@/lib/demo-store';
import { date } from '@/lib/format';

export default function CustomersPage() {
  const [state, setState] = useState<'all' | Subscription>('all');
  const store = useStore();
  const rows = customers.filter((c) => state === 'all' || store.sub[c.id] === state);
  return (
    <>
      <PageHeader
        title="Pelanggan"
        description="Perusahaan berlangganan dan status langganannya. Hanya data layanan; isi buku tidak terlihat di sini."
        actions={<LinkButton href="/admin/customers/new"><Plus /> Buat pelanggan</LinkButton>}
      />
      <div className="mb-4">
        <Segmented
          label="Saring status langganan"
          value={state}
          onChange={setState}
          options={[
            { id: 'all', label: 'Semua', count: customers.length },
            ...(Object.keys(SUBSCRIPTION_LABEL) as Subscription[]).map((s) => ({ id: s, label: SUBSCRIPTION_LABEL[s], count: customers.filter((c) => store.sub[c.id] === s).length })),
          ]}
        />
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table className="min-w-[760px]">
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">Perusahaan</TableHead>
              <TableHead>Pemilik bisnis</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Kursi</TableHead>
              <TableHead className="pr-5">Keterangan</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((c) => (
              <TableRow key={c.id} className="align-top">
                <TableCell className="pl-5">
                  <Link href={`/admin/customers/${c.id}`} className="font-medium hover:underline">{c.name}</Link>
                  <span className="num block text-xs text-muted-foreground">NPWP {c.npwp}. Pelanggan sejak {date(c.since)}</span>
                </TableCell>
                <TableCell>{c.owner.name}<span className="block text-xs text-muted-foreground">{c.owner.email}</span></TableCell>
                <TableCell><SubscriptionPill state={store.sub[c.id]} /></TableCell>
                <TableCell className="num text-right">{seatsUsed(store, c.id)} / {store.seats[c.id]}</TableCell>
                <TableCell className="pr-5 text-sm whitespace-normal text-muted-foreground">{store.sub[c.id] === c.state ? c.dueNote : 'Diubah di sesi demo ini'}{store.cancelAt[c.id] && `. Pembatalan terjadwal berlaku ${date(store.cancelAt[c.id]!)}`}</TableCell>
              </TableRow>
            ))}
            {!rows.length && (
              <TableRow><TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">Tidak ada pelanggan dengan status ini.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
