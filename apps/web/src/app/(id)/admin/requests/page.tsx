'use client';

import Link from 'next/link';
import { ConfirmAction } from '@/components/confirm';
import { fakeAdminSave } from '@/components/admin-shell';
import { Notice, PageHeader, Pill } from '@/components/kit';
import { accountRequests, customerById, roleLabel } from '@/lib/demo-data';
import { dateTime } from '@/lib/format';

export default function AccountRequestsPage() {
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
