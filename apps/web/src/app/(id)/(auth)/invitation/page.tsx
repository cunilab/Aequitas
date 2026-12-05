'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, Pill } from '@/components/kit';
import { invites, roleLabel } from '@/lib/demo-data';

const invite = invites[0];

export default function AcceptInvitePage() {
  const router = useRouter();
  const [pw, setPw] = useState('');
  const [tried, setTried] = useState(false);
  const bad = pw.length < 12;
  return (
    <div className="w-full max-w-md">
      <p className="text-sm text-muted-foreground">Tautan aktivasi dari tim Aequitas, atas permintaan pemilik bisnis Andi Pratama</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Aktifkan akun</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">Anda diberi akses ke PT Nusantara Solusi Persada. Tautan ini hanya bisa dipakai sekali. Bila Anda sudah punya akun Aequitas, masuk dulu lalu terima keanggotaan perusahaan ini.</p>
      <div className="mt-6 rounded-lg border bg-card p-5 text-sm">
        <dl className="grid grid-cols-[110px_1fr] gap-y-2.5">
          <dt className="text-muted-foreground">Email</dt><dd>{invite.email}</dd>
          <dt className="text-muted-foreground">Peran</dt><dd className="flex flex-wrap gap-1.5">{invite.roles.map((r) => <Pill key={r}>{roleLabel(r)}</Pill>)}</dd>
          <dt className="text-muted-foreground">Berlaku sampai</dt><dd className="num">5 Jan 2027</dd>
        </dl>
        <p className="mt-4 text-xs text-muted-foreground">Email saja tidak cukup untuk mengaktifkan akses. Sebagai Penyusun, Anda bisa menyusun draf jurnal, faktur dan pembayaran. Draf diposting oleh Peninjau.</p>
      </div>
      <form noValidate className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); setTried(true); if (!bad) router.push('/dashboard'); }}>
        <Field label="Buat kata sandi" htmlFor="password" hint={!tried ? 'Minimal 12 karakter.' : undefined}>
          <Input id="password" type="password" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={tried && bad ? true : undefined} className="h-10" />
          {tried && bad && <p className="text-xs text-destructive">Kata sandi minimal 12 karakter. Sekarang {pw.length}.</p>}
        </Field>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" className="h-10">Aktifkan akun</Button>
          <Button type="button" variant="ghost" className="h-10" onClick={() => router.push('/login')}>Sudah punya akun? Masuk</Button>
        </div>
      </form>
    </div>
  );
}
