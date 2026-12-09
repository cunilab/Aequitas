'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ConfirmAction } from '@/components/confirm';
import { fakeAdminSave } from '@/components/admin-shell';
import { Notice, PageHeader, Pill } from '@/components/kit';
import { accountRequests, customerById, roleLabel } from '@/lib/demo-data';
import { dateTime } from '@/lib/format';
import { useSession } from '@/components/session-context';
import { api, ApiError } from '@/lib/api';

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
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = () => {
    void api<{ requests: RequestRow[] }>('/api/admin/requests')
      .then((body) => setRows(body.requests ?? []))
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Permintaan gagal. Coba lagi.'));
  };
  useEffect(load, []);
  const decide = (id: string, decision: 'fulfill' | 'decline', reason?: string) => {
    void api(`/api/admin/requests/${id}`, { method: 'POST', body: JSON.stringify({ decision, reason }) })
      .then(load)
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Permintaan gagal. Coba lagi.'));
  };
  return (
    <>
      <PageHeader title="Permintaan akun" description="Penuhi dengan tautan aktivasi, atau tolak dengan alasan." />
      {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}
      <ul className="space-y-4">
        {rows.map((row) => {
          let roles: string[] = [];
          try { roles = JSON.parse(row.roles_json) as string[]; } catch { roles = []; }
          return (
            <li key={row.id} className="rounded-lg border bg-card p-5">
              <p className="font-medium">{row.email} <Pill tone="warning">Menunggu</Pill></p>
              <p className="mt-1 text-sm text-muted-foreground">{row.company_name}. {row.purpose}</p>
              <p className="mt-2 text-sm">{roles.join(', ')}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground" onClick={() => decide(row.id, 'fulfill')}>Penuhi</button>
                <button type="button" className="h-9 rounded-md border px-3 text-sm" onClick={() => {
                  const reason = window.prompt('Alasan penolakan');
                  if (reason?.trim()) decide(row.id, 'decline', reason.trim());
                }}>Tolak</button>
              </div>
            </li>
          );
        })}
        {!rows.length && <li className="text-sm text-muted-foreground">Tidak ada permintaan yang menunggu.</li>}
      </ul>
    </>
  );
}

function DemoRequests() {
  return (
    <>
      <PageHeader title="Permintaan akun" description="Permintaan akun tambahan dari pemilik bisnis pelanggan. Periksa permintaannya, lalu penuhi dengan tautan aktivasi atau tolak dengan alasan." />
      <Notice tone="info" className="mb-6">
        Penuhi hanya bila permintaan datang dari pemilik bisnis yang tercatat dan kursinya cukup. Mengirim ulang tautan membatalkan tautan lama. Jangan memberi tahu pemohon tentang akun di perusahaan lain.
      </Notice>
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
                    <Pill tone="warning">Menunggu</Pill>
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    <Link href={`/admin/customers/${c.id}`} className="hover:underline">{c.name}</Link>, diminta {r.by} (pemilik bisnis), <span className="num">{dateTime(r.at)}</span>
                  </p>
                </div>
                <span className="num text-xs text-muted-foreground">{r.id}</span>
              </div>
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                <div><dt className="text-xs text-muted-foreground">Peran diminta</dt><dd>{r.roles.map(roleLabel).join(', ')}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Tujuan</dt><dd>{r.purpose}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Kursi</dt><dd className="num">{used} dari {c.seats} terpakai</dd></div>
              </dl>
              <div className="mt-5 flex flex-wrap items-start gap-2">
                <ConfirmAction
                  allowed={used < c.seats ? { ok: true } : { ok: false, reason: 'Kursi penuh. Naikkan batas kursi pelanggan dulu.' }}
                  label="Penuhi"
                  title={`Penuhi ${r.id}?`}
                  description={`Akun untuk ${r.email} dibuat di ${c.name} dan tautan aktivasi sekali pakai dikirim. Pemilik melihat status Dipenuhi; penerimaan tautan ditampilkan terpisah.`}
                  confirmLabel="Penuhi dan kirim tautan"
                  onConfirm={() => fakeAdminSave(`Tautan aktivasi akan dikirim ke ${r.email}.`)}
                />
                <ConfirmAction
                  variant="outline"
                  allowed={{ ok: true }}
                  label="Tolak"
                  title={`Tolak ${r.id}?`}
                  description="Pemilik bisnis melihat status Ditolak beserta alasan ini."
                  confirmLabel="Tolak permintaan"
                  needReason
                  onConfirm={() => fakeAdminSave('Permintaan akan ditolak.')}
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
