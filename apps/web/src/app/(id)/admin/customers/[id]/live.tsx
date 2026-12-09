'use client';

import { useEffect, useState } from 'react';
import { SubscriptionPill } from '@/components/account-views';
import { ConfirmAction } from '@/components/confirm';
import { Facts, Notice, PageHeader, Panel } from '@/components/kit';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { api, ApiError } from '@/lib/api';
import { SUBSCRIPTION_LABEL, type Subscription } from '@/lib/demo-data';
import { dateTime } from '@/lib/format';

type Owner = { identity_id: string; name: string; email: string };
type SessionRow = { id: string; started_at: string; user_agent: string | null; place: string | null };
type Detail = {
  id: string;
  name: string;
  status: Subscription;
  seat_limit: number;
  seats_used: number;
  owner: Owner | null;
  sessions: SessionRow[];
  setup: { pending: boolean; kind: string; expires_at: string } | null;
};

export function CustomerLive({ id }: { id: string }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    api<Detail>(`/api/admin/companies/${id}`)
      .then((body) => {
        if (!cancel) setDetail(body);
      })
      .catch((err: unknown) => {
        if (!cancel) setError(err instanceof ApiError ? err.message : 'Pelanggan tidak dapat dimuat.');
      });
    return () => {
      cancel = true;
    };
  }, [id]);

  const sendSetup = () => {
    const identity = detail?.owner?.identity_id;
    if (!identity) return;
    setNotice(null);
    api(`/api/admin/identities/${identity}/setup-link`, { method: 'POST' })
      .then(() => setNotice('Tautan penyiapan dikirim.'))
      .catch((err: unknown) => setNotice(err instanceof ApiError ? err.message : 'Tautan belum terkirim.'));
  };

  if (error) {
    return (
      <>
        <PageHeader back={{ href: '/admin', label: 'Pelanggan' }} title="Pelanggan" />
        <p role="alert" className="text-sm text-destructive">{error}</p>
      </>
    );
  }
  if (!detail) return <p className="text-sm text-muted-foreground">Memuat pelanggan…</p>;

  return (
    <>
      <PageHeader
        back={{ href: '/admin', label: 'Pelanggan' }}
        title={detail.name}
        description="Data layanan saja: kursi, status langganan, sesi dan tautan penyiapan."
        actions={<SubscriptionPill state={detail.status} />}
      />
      {notice && <Notice className="mb-4">{notice}</Notice>}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <Panel>
            <Facts
              items={[
                { label: 'Pemilik bisnis', value: detail.owner ? <>{detail.owner.name}<span className="block text-xs text-muted-foreground">{detail.owner.email}</span></> : 'Belum ada pemilik aktif' },
                { label: 'Status langganan', value: <span className="flex flex-col items-start gap-1"><SubscriptionPill state={detail.status} /><span className="text-xs text-muted-foreground">{SUBSCRIPTION_LABEL[detail.status]}. Perubahan langganan belum tersedia.</span></span> },
                { label: 'Tautan penyiapan', value: detail.setup ? <span className="num">Menunggu, berlaku sampai {dateTime(detail.setup.expires_at)}</span> : 'Tidak ada tautan yang menunggu' },
              ]}
            />
            <div className="mt-4">
              <Button variant="outline" className="h-9" disabled={!detail.owner} onClick={sendSetup}>Kirim tautan penyiapan</Button>
            </div>
          </Panel>
          <Panel title="Sesi" description="Sesi yang masih terbuka di perusahaan ini." flush>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Mulai</TableHead>
                  <TableHead>Perangkat</TableHead>
                  <TableHead>Tempat</TableHead>
                  <TableHead className="pr-5"><span className="sr-only">Tindakan</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {detail.sessions.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="num pl-5 whitespace-nowrap">{dateTime(row.started_at)}</TableCell>
                    <TableCell>{row.user_agent || '—'}</TableCell>
                    <TableCell>{row.place || '—'}</TableCell>
                    <TableCell className="pr-5 text-right">
                      <ConfirmAction
                        allowed={{ ok: true }}
                        label="Cabut"
                        title="Cabut sesi ini?"
                        description="Sesi di perusahaan ini berakhir pada permintaan berikutnya. Orang ini bisa masuk lagi."
                        confirmLabel="Cabut"
                        variant="outline"
                        className="h-8"
                        onConfirm={() => {
                          void api(`/api/companies/${detail.id}/sessions/${row.id}/revoke`, { method: 'POST' })
                            .then(() => {
                              setNotice('Sesi di perusahaan ini dicabut.');
                              setDetail((current) => current && { ...current, sessions: current.sessions.filter((item) => item.id !== row.id) });
                            })
                            .catch((err: unknown) => setNotice(err instanceof ApiError ? err.message : 'Sesi belum dicabut.'));
                        }}
                      />
                    </TableCell>
                  </TableRow>
                ))}
                {!detail.sessions.length && <TableRow><TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">Tidak ada sesi terbuka.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </Panel>
        </div>
        <Panel title="Kursi">
          <p className="num text-2xl font-semibold">{detail.seats_used} / {detail.seat_limit}</p>
          <p className="mt-2 text-sm text-muted-foreground">Akun aktif, termasuk Auditor. Perubahan batas kursi belum tersedia.</p>
        </Panel>
      </div>
    </>
  );
}
