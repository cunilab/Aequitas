'use client';

import Link from 'next/link';
import { useState } from 'react';
import { MailCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/kit';
import { api, ApiError } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bad = !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);
  if (sent)
    return (
      <div className="w-full max-w-sm text-center">
        <div className="mx-auto mb-4 w-fit rounded-full border bg-card p-3"><MailCheck className="size-5 text-primary" aria-hidden /></div>
        <h1 className="text-2xl font-semibold tracking-tight">Periksa email Anda</h1>
        <p className="mt-2 text-sm text-muted-foreground">Bila {email} terdaftar, tautan untuk membuat kata sandi baru sudah dikirim. Tautan berlaku 4 jam dan hanya sekali.</p>
        <Link href="/login" className="mt-6 inline-block text-sm text-primary hover:underline">Kembali ke halaman masuk</Link>
      </div>
    );
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold tracking-tight">Lupa kata sandi</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">Masukkan email akun Anda. Kami kirim tautan untuk membuat kata sandi baru.</p>
      <form noValidate className="mt-8 space-y-4" onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (bad) return;
        setError(null);
        void api('/api/recovery/password', { method: 'POST', body: JSON.stringify({ email }) })
          .then(() => setSent(true))
          .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Permintaan gagal. Coba lagi.'));
      }}>
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={tried && bad ? true : undefined} className="h-10" />
          {tried && bad && <p className="text-xs text-destructive">Masukkan email yang valid.</p>}
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        </Field>
        <Button type="submit" className="h-10 w-full">Kirim tautan</Button>
      </form>
      <p className="mt-6 text-sm"><Link href="/login" className="text-primary hover:underline">Kembali ke halaman masuk</Link></p>
    </div>
  );
}
