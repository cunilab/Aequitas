'use client';

import Link from 'next/link';
import { useState } from 'react';
import { LoadGate, LoadMore } from '@/components/books-kit';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PageHeader } from '@/components/kit';
import { api } from '@/lib/api';
import { usePaged } from '@/lib/use-load';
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
  target_label: string;
  reason: string | null;
};

function platformAudit(_: string, next: unknown, failed: string) {
  const query = new URLSearchParams();
  if (failed) query.set('failed', '1');
  if (next) query.set('before', String(next));
  return api<{ items: AuditRow[]; next: string | null }>(`/api/admin/audit?${query}`);
}

export default function PlatformAuditPage() {
  const t = useTranslations();
  const fmt = useFormat();
  const [failed, setFailed] = useState(false);
  // The trail belongs to the platform, not to a company: the key only has to be set.
  const load = usePaged('platform', failed ? 'failed' : '', platformAudit);
  const labels = new Map([
    ['login', t('adminAudit.login')],
    ['login_failed', t('adminAudit.login_failed')],
    ['locale_changed', t('adminAudit.locale_changed')],
    ['name_changed', t('adminAudit.name_changed')],
    ['password_set', t('adminAudit.password_set')],
    ['login_request', t('adminAudit.login_request')],
    ['company_create', t('adminAudit.company_create')],
    ['login_request_fulfill', t('audit.login_request_fulfill')],
    ['login_request_decline', t('audit.login_request_decline')],
    ['session_revoke', t('audit.session_revoke')],
    ['setup_link', t('audit.setup_link')],
    ['owner_invitation', t('audit.owner_invitation')],
  ]);
  const actor = (row: AuditRow) => row.actor_name ?? (row.actor_kind === 'anonymous' ? t('adminAudit.unknownVisitor') : t('adminAudit.unknownActor'));
  const target = (row: AuditRow) => {
    if (row.action === 'locale_changed') return row.target === 'en' ? t('adminAudit.languageEn') : t('adminAudit.languageId');
    if (row.action === 'name_changed') return t('adminAudit.fullName');
    return row.target_label;
  };
  return (
    <>
      <PageHeader title={t('adminAudit.platformAudit')} description={t('adminAudit.actionsRecordedPlatformAuditNewest')} />
      <label htmlFor="show-failed" className="mb-4 flex w-fit items-center gap-2 text-sm">
        <Checkbox id="show-failed" checked={failed} onCheckedChange={(checked) => setFailed(Boolean(checked))} />
        {t('adminAudit.showFailedSignIns')}
      </label>
      <LoadGate load={load}>
        {({ items, next, busy, moreError }) => (
          <>
            <div className="overflow-x-auto rounded-lg border bg-card">
              <Table className="min-w-[760px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">{t('adminAudit.time')}</TableHead>
                    <TableHead>{t('adminAudit.actor')}</TableHead>
                    <TableHead>{t('adminAudit.customer')}</TableHead>
                    <TableHead>{t('adminAudit.action')}</TableHead>
                    <TableHead className="pr-5">{t('adminAudit.target')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((row) => (
                    <TableRow key={row.id} className="align-top">
                      <TableCell className="num pl-5 whitespace-nowrap text-muted-foreground">{fmt.signInAt(row.at)}</TableCell>
                      <TableCell>{actor(row)}</TableCell>
                      <TableCell>
                        {row.company_id ? <Link prefetch={false} href={`/admin/customers/${row.company_id}`} className="hover:underline">{row.company_name || row.company_id}</Link> : '—'}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{labels.get(row.action) ?? t('adminAudit.actionUnknown', { action: row.action })}</TableCell>
                      <TableCell className="pr-5 whitespace-normal break-all" title={row.target}>
                        {target(row)}
                        {row.reason && <span className="block text-xs text-muted-foreground">{t('adminAudit.reason')} {row.reason}</span>}
                      </TableCell>
                    </TableRow>
                  ))}
                  {!items.length && <TableRow><TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">{t('adminAudit.thereAreNoRecordsYet')}</TableCell></TableRow>}
                </TableBody>
              </Table>
            </div>
            <LoadMore next={next} busy={busy} error={moreError} onMore={load.more} />
          </>
        )}
      </LoadGate>
    </>
  );
}
