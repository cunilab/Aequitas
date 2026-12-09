'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SubscriptionPill } from '@/components/account-views';
import { LinkButton, PageHeader, Segmented } from '@/components/kit';
import { SUBSCRIPTIONS, type Subscription } from '@/lib/demo-data';
import { subscriptionLabel } from '@/i18n/labels';
import { api, ApiError } from '@/lib/api';
import { useTranslations } from 'next-intl';

type CompanyRow = {
  id: string;
  name: string;
  status: Subscription;
  seat_limit: number;
  seats_used: number;
  owner_name: string | null;
  owner_email: string | null;
};

const STATES = SUBSCRIPTIONS;

export default function CustomersPage() {
  const t = useTranslations();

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
        if (!cancel) setError(err instanceof ApiError ? err.message : t('admin.daftar-pelanggan-tidak-dapat-dimuat'));
      });
    return () => {
      cancel = true;
    };
  }, []);
  const shown = rows.filter((row) => state === 'all' || row.status === state);
  return (
    <>
      <PageHeader
        title={t('admin.pelanggan')}
        description={t('admin.perusahaan-berlangganan-dan-status-langgan')}
        actions={<LinkButton href="/admin/customers/new"><Plus /> {t('admin.buat-pelanggan')}</LinkButton>}
      />
      {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}
      <div className="mb-4">
        <Segmented
          label={t('admin.saring-status-langganan')}
          value={state}
          onChange={setState}
          options={[
            { id: 'all', label: t('audit.semua'), count: rows.length },
            ...STATES.map((item) => ({ id: item, label: subscriptionLabel(t, item), count: rows.filter((row) => row.status === item).length })),
          ]}
        />
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table className="min-w-[760px]">
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">{t('admin.perusahaan')}</TableHead>
              <TableHead>{t('admin.pemilik-bisnis')}</TableHead>
              <TableHead>{t('admin.status')}</TableHead>
              <TableHead className="pr-5 text-right">{t('admin.kursi')}</TableHead>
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
              <TableRow><TableCell colSpan={4} className="py-10 text-center text-sm text-muted-foreground">{t('admin.tidak-ada-pelanggan-dengan-status-ini')}</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
