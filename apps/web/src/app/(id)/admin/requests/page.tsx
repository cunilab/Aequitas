'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ConfirmAction } from '@/components/confirm';
import { fakeAdminSave } from '@/components/admin-shell';
import { Notice, PageHeader, Pill } from '@/components/kit';
import { accountRequests, customerById } from '@/lib/demo-data';
import { roleLabel, uiText } from '@/i18n/labels';
import { dateTime } from '@/lib/format';
import { useSession } from '@/components/session-context';
import { api, ApiError } from '@/lib/api';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

type RequestRow = {
  id: string;
  company_id: string;
  company_name: string;
  email: string;
  roles_json: string;
  purpose: string;
  status: string;
};

function LiveRequests() {
  const t = useTranslations();

  const [rows, setRows] = useState<RequestRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = () => {
    void api<{ requests: RequestRow[] }>('/api/admin/requests')
      .then((body) => setRows(body.requests ?? []))
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : t('errors.fallback')));
  };
  useEffect(load, []);
  const decide = (id: string, decision: 'fulfill' | 'decline', reason?: string) => {
    void api(`/api/admin/requests/${id}`, { method: 'POST', body: JSON.stringify({ decision, reason }) })
      .then(load)
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : t('errors.fallback')));
  };
  return (
    <>
      <PageHeader title={t('adminRequests.permintaan-akun')} description={t('adminRequests.penuhi-dengan-tautan-aktivasi-atau-tolak-d')} />
      {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}
      <ul className="space-y-4">
        {rows.map((row) => {
          let roles: string[] = [];
          try { roles = JSON.parse(row.roles_json) as string[]; } catch { roles = []; }
          return (
            <li key={row.id} className="rounded-lg border bg-card p-5">
              <p className="font-medium">{row.email} <Pill tone="warning">{t('adminRequests.menunggu')}</Pill></p>
              <p className="mt-1 text-sm text-muted-foreground">{row.company_name}. {row.purpose}</p>
              <p className="mt-2 text-sm">{roles.join(', ')}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground" onClick={() => decide(row.id, 'fulfill')}>{t('adminRequests.penuhi')}</button>
                <button type="button" className="h-9 rounded-md border px-3 text-sm" onClick={() => {
                  const reason = window.prompt(t('adminRequests.alasan-penolakan'));
                  if (reason?.trim()) decide(row.id, 'decline', reason.trim());
                }}>{t('adminRequests.tolak')}</button>
              </div>
            </li>
          );
        })}
        {!rows.length && <li className="text-sm text-muted-foreground">{t('adminRequests.tidak-ada-permintaan-yang-menunggu')}</li>}
      </ul>
    </>
  );
}

function DemoRequests() {
  const t = useTranslations();
  const fmt = useFormat();

  return (
    <>
      <PageHeader title={t('adminRequests.permintaan-akun')} description={t('adminRequests.permintaan-akun-tambahan-dari-pemilik-bisn')} />
      <Notice tone="info" className="mb-6">
        {t('adminRequests.penuhi-hanya-bila-permintaan-datang-dari-p')} </Notice>
      <ul className="space-y-4">
        {accountRequests.map((r) => {
          const c = customerById(r.customer)!;
          const used = c.logins.filter((l) => l.status === 'Aktif').length;
          return (
            <li key={r.id} className="rounded-lg border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {r.email}
                    <Pill tone="warning">{t('adminRequests.menunggu')}</Pill>
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    <Link href={`/admin/customers/${c.id}`} className="hover:underline">{c.name}</Link>{t('adminRequests.diminta')} {r.by} {t('adminRequests.pemilik-bisnis')} <span className="num">{fmt.dateTime(r.at)}</span>
                  </p>
                </div>
                <span className="num text-xs text-muted-foreground">{r.id}</span>
              </div>
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                <div><dt className="text-xs text-muted-foreground">{t('adminRequests.peran-diminta')}</dt><dd>{r.roles.map((id) => roleLabel(t, id)).join(', ')}</dd></div>
                <div><dt className="text-xs text-muted-foreground">{t('adminRequests.tujuan')}</dt><dd>{uiText(t, r.purpose)}</dd></div>
                <div><dt className="text-xs text-muted-foreground">{t('adminRequests.kursi')}</dt><dd className="num">{used} {t('adminRequests.dari')} {c.seats} {t('adminRequests.terpakai')}</dd></div>
              </dl>
              <div className="mt-5 flex flex-wrap items-start gap-2">
                <ConfirmAction
                  allowed={used < c.seats ? { ok: true } : { ok: false, reason: t('adminRequests.kursi-penuh-naikkan-batas-kursi-pelanggan') }}
                  label={t('adminRequests.penuhi')}
                  title={t('adminRequests.penuhi-p0', { p0: r.id })}
                  description={t('adminRequests.akun-untuk-p0-dibuat-di-p1-dan-tautan-ak', { p0: r.email, p1: c.name })}
                  confirmLabel={t('adminRequests.penuhi-dan-kirim-tautan')}
                  onConfirm={() => fakeAdminSave(t('adminRequests.tautan-aktivasi-akan-dikirim-ke-p0', { p0: r.email }))}
                />
                <ConfirmAction
                  variant="outline"
                  allowed={{ ok: true }}
                  label={t('adminRequests.tolak')}
                  title={t('adminRequests.tolak-p0', { p0: r.id })}
                  description={t('adminRequests.pemilik-bisnis-melihat-status-ditolak-bese')}
                  confirmLabel={t('companiesIdCompanyDetail.tolak-permintaan')}
                  needReason
                  onConfirm={() => fakeAdminSave(t('adminRequests.permintaan-akan-ditolak'))}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export default function AccountRequestsPage() {
  const { state } = useSession();
  if (state.status === 'live' && state.session.identity.kind === 'operator') return <LiveRequests />;
  return <DemoRequests />;
}
