'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PageHeader } from '@/components/kit';
import { api, ApiError } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

type AuditRow = {
  id: string;
  at: string;
  actor_name: string | null;
  actor_kind: string;
  company_id: string | null;
  company_name: string | null;
  action: string;
  target: string;
  reason: string | null;
};

export default function PlatformAuditPage() {
  const t = useTranslations();
  const fmt = useFormat();

  const [rows, setRows] = useState<AuditRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancel = false;
    api<{ events: AuditRow[] }>('/api/admin/audit')
      .then((body) => {
        if (!cancel) setRows(body.events ?? []);
      })
      .catch((err: unknown) => {
        if (!cancel) setError(err instanceof ApiError ? err.message : 'Audit platform tidak dapat dimuat.');
      });
    return () => {
      cancel = true;
    };
  }, []);
  return (
    <>
      <PageHeader title={t('adminAudit.audit-platform')} description={t('adminAudit.tindakan-yang-tercatat-di-platform-audit-p')} />
      {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table className="min-w-[760px]">
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">{t('adminAudit.waktu')}</TableHead>
              <TableHead>{t('adminAudit.pelaku')}</TableHead>
              <TableHead>{t('adminAudit.pelanggan')}</TableHead>
              <TableHead>{t('adminAudit.tindakan')}</TableHead>
              <TableHead className="pr-5">{t('adminAudit.target')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id} className="align-top">
                <TableCell className="num pl-5 whitespace-nowrap text-muted-foreground">{fmt.dateTime(row.at)}</TableCell>
                <TableCell>{row.actor_name || row.actor_kind}</TableCell>
                <TableCell>
                  {row.company_id ? <Link href={`/admin/customers/${row.company_id}`} className="hover:underline">{row.company_name || row.company_id}</Link> : '—'}
                </TableCell>
                <TableCell className="whitespace-nowrap">{row.action}</TableCell>
                <TableCell className="pr-5 whitespace-normal">
                  {row.target}
                  {row.reason && <span className="block text-xs text-muted-foreground">{t('adminAudit.alasan')} {row.reason}</span>}
                </TableCell>
              </TableRow>
            ))}
            {!rows.length && !error && <TableRow><TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">{t('adminAudit.belum-ada-catatan')}</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
