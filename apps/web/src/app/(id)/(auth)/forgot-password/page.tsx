'use client';

import Link from 'next/link';
import { useState } from 'react';
import { MailCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/kit';
import { api, ApiError } from '@/lib/api';
import { useTranslations } from 'next-intl';

export default function ForgotPasswordPage() {
  const t = useTranslations();

  const [email, setEmail] = useState('');
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bad = !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);
  if (sent)
    return (
      <div className="w-full max-w-sm text-center">
        <div className="mx-auto mb-4 w-fit rounded-full border bg-card p-3"><MailCheck className="size-5 text-primary" aria-hidden /></div>
        <h1 className="text-2xl font-semibold tracking-tight">{t('forgotPassword.checkYourEmail')}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t('forgotPassword.if')} {email} {t('forgotPassword.isRegisteredLinkCreateNew')}</p>
        <Link href="/login" className="mt-6 inline-block text-sm text-primary hover:underline">{t('forgotPassword.backToSignIn')}</Link>
      </div>
    );
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold tracking-tight">{t('forgotPassword.forgotYourPassword')}</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">{t('forgotPassword.enterYourAccountEmailWe')}</p>
      <form noValidate className="mt-8 space-y-4" onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (bad) return;
        setError(null);
        void api('/api/recovery/password', { method: 'POST', body: JSON.stringify({ email }) })
          .then(() => setSent(true))
          .catch((err: unknown) => setError(err instanceof ApiError ? err.message : t('errors.fallback')));
      }}>
        <Field label={t('forgotPassword.email')} htmlFor="email">
          <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={tried && bad ? true : undefined} className="h-10" />
          {tried && bad && <p className="text-xs text-destructive">{t('forgotPassword.enterAValidEmail')}</p>}
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        </Field>
        <Button type="submit" className="h-10 w-full">{t('forgotPassword.sendLink')}</Button>
      </form>
      <p className="mt-6 text-sm"><Link href="/login" className="text-primary hover:underline">{t('forgotPassword.backToSignIn')}</Link></p>
    </div>
  );
}
