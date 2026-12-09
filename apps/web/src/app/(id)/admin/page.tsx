'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SubscriptionPill } from '@/components/account-views';
import { LinkButton, PageHeader, Segmented } from '@/components/kit';
import { SUBSCRIPTION_LABEL, type Subscription } from '@/lib/demo-data';
import { api, ApiError } from '@/lib/api';

type CompanyRow = {
  id: string;
  name: string;
  status: Subscription;
  seat_limit: number;
  seats_used: number;
  owner_name: string | null;
  owner_email: string | null;
};

const STATES = Object.keys(SUBSCRIPTION_LABEL) as Subscription[];

export default function CustomersPage() {
  const [state, setState] = useState<'all' | Subscription>('all');
  const [rows, setRows] = useState<CompanyRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancel = false;
    api<{ companies: CompanyRow[] }>('/api/admin/companies')
      .then((body) => {
        if (!cancel) setRows(body.companies ?? []);
      })
      .catch((err: unknown) => {
        if (!cancel) setError(err instanceof ApiError ? err.message : 'Daftar pelanggan tidak dapat dimuat.');
      });
    return () => {
      cancel = true;
    };
  }, []);
  const shown = rows.filter((row) => state === 'all' || row.status === state);
  return (
    <>
      <PageHeader
        title="Pelanggan"
        description="Perusahaan berlangganan dan status langganannya. Hanya data layanan; isi buku tidak terlihat di sini."
        actions={<LinkButton href="/admin/customers/new"><Plus /> Buat pelanggan</LinkButton>}
      />
      {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}
      <div className="mb-4">
        <Segmented
          label="Saring status langganan"
          value={state}
          onChange={setState}
          options={[
            { id: 'all', label: 'Semua', count: rows.length },
            ...STATES.map((item) => ({ id: item, label: SUBSCRIPTION_LABEL[item], count: rows.filter((row) => row.status === item).length })),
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
              <TableHead className="pr-5 text-right">Kursi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="pl-5">
                  <Link href={`/admin/customers/${row.id}`} className="font-medium hover:underline">{row.name}</Link>
                </TableCell>
                <TableCell>{row.owner_name || '—'}<span className="block text-xs text-muted-foreground">{row.owner_email}</span></TableCell>
                <TableCell><SubscriptionPill state={row.status} /></TableCell>
                <TableCell className="num pr-5 text-right">{row.seats_used} / {row.seat_limit}</TableCell>
              </TableRow>
            ))}
            {!shown.length && !error && (
              <TableRow><TableCell colSpan={4} className="py-10 text-center text-sm text-muted-foreground">Tidak ada pelanggan dengan status ini.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
