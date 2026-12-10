'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/kit';
import { api, ApiError } from '@/lib/api';
import { useTranslations } from 'next-intl';

function RecoveryForm() {
  const t = useTranslations();

  const router = useRouter();
  const token = useSearchParams().get('token') ?? '';
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  if (!token) {
    return (
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold tracking-tight">{t('recovery.theLinkIsNotValid')}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t('recovery.openLinkRecoveryEmailLink')}</p>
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
            .catch((err: unknown) => setError(err instanceof ApiError ? err.message : t('errors.fallback')))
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

export default function RecoveryPage() {
  return (
    <Suspense fallback={null}>
      <RecoveryForm />
    </Suspense>
  );
}
