'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/kit';

export default function SignUpPage() {
  const router = useRouter();
  const [f, setF] = useState({ name: '', email: '', pw: '' });
  const [tried, setTried] = useState(false);
  const errors = {
    name: !f.name.trim() ? 'Nama wajib diisi.' : undefined,
    email: !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email) ? 'Masukkan email yang valid.' : undefined,
    pw: f.pw.length < 12 ? 'Kata sandi minimal 12 karakter.' : undefined,
  };
  const ok = !Object.values(errors).some(Boolean);
  const err = (k: keyof typeof errors) => tried && errors[k] && <p className="text-xs text-destructive">{errors[k]}</p>;
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold tracking-tight">Buat akun</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">Setelah mendaftar, Anda menyiapkan perusahaan pertama: identitas, status PKP dan saldo awal.</p>
      <form noValidate className="mt-8 space-y-4" onSubmit={(e) => { e.preventDefault(); setTried(true); if (ok) router.push('/onboarding'); }}>
        <Field label="Nama lengkap" htmlFor="name"><Input id="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-invalid={tried && errors.name ? true : undefined} className="h-10" />{err('name')}</Field>
        <Field label="Email kerja" htmlFor="email"><Input id="email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} aria-invalid={tried && errors.email ? true : undefined} className="h-10" />{err('email')}</Field>
        <Field label="Kata sandi" htmlFor="password" hint={!tried ? 'Minimal 12 karakter.' : undefined}><Input id="password" type="password" value={f.pw} onChange={(e) => setF({ ...f, pw: e.target.value })} aria-invalid={tried && errors.pw ? true : undefined} className="h-10" />{err('pw')}</Field>
        <Button type="submit" className="h-10 w-full">Daftar</Button>
      </form>
      <p className="mt-6 text-sm text-muted-foreground">Sudah punya akun? <Link href="/login" className="text-primary hover:underline">Masuk</Link></p>
    </div>
  );
}
