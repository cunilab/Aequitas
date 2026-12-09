'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/kit';
import { api, ApiError } from '@/lib/api';

function RecoveryForm() {
  const router = useRouter();
  const token = useSearchParams().get('token') ?? '';
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  if (!token) {
    return (
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold tracking-tight">Tautan tidak valid</h1>
        <p className="mt-2 text-sm text-muted-foreground">Buka tautan dari email pemulihan. Tautan berlaku 4 jam dan hanya sekali.</p>
        <Link href="/forgot-password" className="mt-6 inline-block text-sm text-primary hover:underline">Minta tautan baru</Link>
      </div>
    );
  }
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold tracking-tight">Buat kata sandi baru</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">Kata sandi lama tidak dipakai lagi. Sesi yang masih terbuka ikut berakhir.</p>
      <form
        noValidate
        className="mt-8 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (pw.length < 12) return setError('Kata sandi minimal 12 karakter.');
          if (pw !== again) return setError('Konfirmasi kata sandi tidak sama.');
          setPending(true);
          setError(null);
          void api('/api/recovery/password/confirm', { method: 'POST', body: JSON.stringify({ token, password: pw }) })
            .then(() => router.push('/login'))
            .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Permintaan gagal. Coba lagi.'))
            .finally(() => setPending(false));
        }}
      >
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Field label="Kata sandi baru" htmlFor="password" hint="Minimal 12 karakter.">
          <Input id="password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className="h-10" />
        </Field>
        <Field label="Ulangi kata sandi baru" htmlFor="password-again">
          <Input id="password-again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className="h-10" />
        </Field>
        <Button type="submit" className="h-10 w-full" disabled={pending}>Simpan kata sandi</Button>
      </form>
    </div>
  );
}

export default function RecoveryPage() {
  return (
    <Suspense fallback={null}>
      <RecoveryForm />
    </Suspense>
  );
}
