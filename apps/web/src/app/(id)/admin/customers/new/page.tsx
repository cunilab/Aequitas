'use client';

import { useState } from 'react';
import { AlertCircle, Copy, Link2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { fakeAdminSave } from '@/components/admin-shell';
import { Field, LinkButton, Notice, PageHeader, Panel } from '@/components/kit';

const digits = (s: string) => s.replace(/\D/g, '');

export default function NewCustomerPage() {
  const [f, setF] = useState({ name: '', npwp: '', owner: '', email: '', seats: '5' });
  const [tried, setTried] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const problem = f.name.trim().length < 3
    ? 'Isi nama perusahaan sesuai akta.'
    : digits(f.npwp).length !== 16
      ? `NPWP harus 16 digit. Sekarang ${digits(f.npwp).length} digit.`
      : f.owner.trim().length < 3
        ? 'Isi nama pemilik bisnis.'
        : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)
          ? 'Masukkan email pemilik yang valid.'
          : !(Number(f.seats) >= 1)
            ? 'Batas kursi minimal 1.'
            : null;

  if (link)
    return (
      <>
        <PageHeader back={{ href: '/admin', label: 'Pelanggan' }} title="Pelanggan dibuat" description={`${f.name} berstatus Aktif. Akun pemilik menunggu aktivasi.`} />
        <Panel title="Tautan aktivasi pemilik" className="max-w-2xl">
          <p className="mb-3 text-sm text-muted-foreground">Kirim ke {f.email}. Tautan hanya bisa dipakai sekali dan berlaku 7 hari; mengirim ulang membatalkan tautan lama.</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="num min-w-0 flex-1 rounded-md border bg-background px-3 py-2 text-sm break-all">{link}</code>
            <Button variant="outline" className="h-9" onClick={() => fakeAdminSave('Tautan disalin (simulasi).')}><Copy aria-hidden /> Salin</Button>
          </div>
          <div className="mt-5 flex gap-2">
            <LinkButton href="/admin">Kembali ke Pelanggan</LinkButton>
          </div>
        </Panel>
      </>
    );

  return (
    <>
      <PageHeader back={{ href: '/admin', label: 'Pelanggan' }} title="Buat pelanggan" description="Buat perusahaan dan akun pemilik bisnisnya setelah pembayaran diterima. Perusahaan langsung berstatus Aktif; tidak ada masa uji coba." />
      <Panel className="max-w-2xl">
        <form
          noValidate
          className="grid gap-5 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (problem) return;
            fakeAdminSave('Pelanggan dan akun pemilik akan dibuat.');
            setLink(`https://aequitas.andresholivin.tech/invitation?token=7f3c-${digits(f.npwp).slice(-4)}-demo`);
          }}
        >
          <Field label="Nama perusahaan sesuai akta" htmlFor="legal-name" className="sm:col-span-2"><Input id="legal-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="h-9 bg-card" /></Field>
          <Field label="NPWP badan (16 digit)" htmlFor="npwp"><Input id="npwp" inputMode="numeric" value={f.npwp} onChange={(e) => setF({ ...f, npwp: e.target.value })} aria-invalid={tried && problem?.includes('NPWP') ? true : undefined} className="num h-9 bg-card" /></Field>
          <Field label="Batas kursi" htmlFor="seats" hint="Jumlah akun aktif yang termasuk langganan."><Input id="seats" type="number" min={1} value={f.seats} onChange={(e) => setF({ ...f, seats: e.target.value })} className="num block h-9 w-28 bg-card" /></Field>
          <Field label="Nama pemilik bisnis" htmlFor="owner-name"><Input id="owner-name" value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })} className="h-9 bg-card" /></Field>
          <Field label="Email pemilik bisnis" htmlFor="owner-email"><Input id="owner-email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className="h-9 bg-card" /></Field>
          <Notice tone="info" icon={Link2} className="sm:col-span-2">Pemilik menerima tautan aktivasi, membuat kata sandi dan memasang MFA, lalu menyiapkan pembukuan. Email saja tidak cukup untuk mengaktifkan akses.</Notice>
          {tried && problem && <p className="flex items-center gap-2 text-sm text-destructive sm:col-span-2"><AlertCircle className="size-4" aria-hidden />{problem}</p>}
          <div className="sm:col-span-2"><Button type="submit" className="h-9">Buat pelanggan</Button></div>
        </form>
      </Panel>
    </>
  );
}
