'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/kit';
import { api, ApiError } from '@/lib/api';
import { useTranslations } from 'next-intl';

function Checking() {
  const t = useTranslations();
  return <p role="status">{t('recovery.checkingLink')}</p>;
}

function RecoveryForm({ token }: { token: string }) {
  const t = useTranslations();

  const router = useRouter();
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [link, setLink] = useState<'checking' | 'valid' | 'invalid' | 'unavailable'>(token ? 'checking' : 'invalid');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!token) return;
    let current = true;
    api('/api/recovery/password/preview', { method: 'POST', body: JSON.stringify({ token }) })
      .then(() => { if (current) setLink('valid'); })
      .catch((err: unknown) => {
        if (current) setLink(err instanceof ApiError && err.status === 404 ? 'invalid' : 'unavailable');
      });
    return () => { current = false; };
  }, [token, attempt]);

  if (link === 'checking') return <Checking />;
  if (link === 'unavailable') return (
    <div className="w-full max-w-sm">
      <p role="alert" className="text-sm text-destructive">{t('errors.unavailable')}</p>
      <Button className="mt-4" onClick={() => { setLink('checking'); setAttempt((value) => value + 1); }}>{t('books.retry')}</Button>
    </div>
  );
  if (link === 'invalid') {
    return (
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold tracking-tight">{t('recovery.theLinkIsNotValid')}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t('recovery.usedOrExpired')}</p>
        <Link href="/forgot-password" className="mt-6 inline-block text-sm text-primary hover:underline">{t('recovery.requestANewLink')}</Link>
      </div>
    );
  }
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold tracking-tight">{t('recovery.createANewPassword')}</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">{t('recovery.theOldPasswordNoLonger')}</p>
      <form
        noValidate
        className="mt-8 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (pw.length < 12) return setError(t('errors.password_length'));
          if (pw !== again) return setError(t('profile.thePasswordConfirmationDoesNot'));
          setPending(true);
          setError(null);
          void api('/api/recovery/password/confirm', { method: 'POST', body: JSON.stringify({ token, password: pw }) })
            .then(() => router.push('/login'))
            .catch((err: unknown) => {
              if (err instanceof ApiError && err.status === 404) setLink('invalid');
              else setError(err instanceof ApiError ? err.message : t('errors.fallback'));
            })
            .finally(() => setPending(false));
        }}
      >
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Field label={t('recovery.newPassword')} htmlFor="password" hint={t('recovery.atLeast12Characters')}>
          <Input id="password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className="h-10" />
        </Field>
        <Field label={t('recovery.repeatTheNewPassword')} htmlFor="password-again">
          <Input id="password-again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className="h-10" />
        </Field>
        <Button type="submit" className="h-10 w-full" disabled={pending}>{t('recovery.savePassword')}</Button>
      </form>
    </div>
  );
}

function RecoveryLink() {
  const token = useSearchParams().get('token') ?? '';
  return <RecoveryForm key={token} token={token} />;
}

export default function RecoveryPage() {
  return (
    <Suspense fallback={<Checking />}>
      <RecoveryLink />
    </Suspense>
  );
}
