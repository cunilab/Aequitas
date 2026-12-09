'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, Pill } from '@/components/kit';
import { customers, type Invite } from '@/lib/demo-data';
import { roleLabel, subscriptionLabel } from '@/i18n/labels';
import { acceptInvite, seatFree, seatsUsed, update, useStore } from '@/lib/demo-store';
import { date, dateTime } from '@/lib/format';
import { api, ApiError } from '@/lib/api';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

function Shell({ eyebrow, title, children }: { eyebrow?: string; title: string; children: ReactNode }) {
  return (
    <div className="w-full max-w-md">
      {eyebrow && <p className="text-sm text-muted-foreground">{eyebrow}</p>}
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">{title}</h1>
      {children}
    </div>
  );
}

function Details({ invite, company }: { invite: Invite; company: string }) {
  const t = useTranslations();
  const fmt = useFormat();

  return (
    <div className="mt-6 rounded-lg border bg-card p-5 text-sm">
      <dl className="grid grid-cols-[110px_1fr] gap-y-2.5">
        <dt className="text-muted-foreground">{t('invitation.perusahaan')}</dt><dd>{company}</dd>
        <dt className="text-muted-foreground">{t('invitation.untuk')}</dt><dd className="break-all">{invite.name}, {invite.email}</dd>
        <dt className="text-muted-foreground">{t('invitation.peran')}</dt><dd className="flex flex-wrap gap-1.5">{invite.roles.map((r) => <Pill key={r}>{roleLabel(t, r)}</Pill>)}</dd>
        <dt className="text-muted-foreground">{t('invitation.berlaku-sampai')}</dt><dd className="num">{fmt.dateTime(invite.expiresAt)}</dd>
      </dl>
    </div>
  );
}

function ToLogin() {
  const t = useTranslations();
  return <Link href="/login" className="mt-6 inline-flex h-10 items-center rounded-md border px-4 text-sm font-medium hover:bg-muted">{t('invitation.ke-halaman-masuk')}</Link>;
}

/** Operator-issued activation link (D-25): only a matching, valid, single-use token, accepted explicitly by its recipient. */
function Invitation() {
  const t = useTranslations();
  const fmt = useFormat();

  const router = useRouter();
  const token = useSearchParams().get('token');
  const s = useStore();
  const invite = s.invites.find((i) => i.token === token);
  const [pw, setPw] = useState('');
  const [tried, setTried] = useState(false);
  const bad = pw.length < 12;

  if (!invite)
    return (
      <Shell title={t('invitation.tautan-aktivasi-tidak-valid')}>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('invitation.tautan-ini-tidak-dikenal-atau-tidak-lengka')}</p>
        <ToLogin />
      </Shell>
    );

  const c = customers.find((x) => x.id === invite.company)!;
  const state = s.sub[invite.company];
  if (invite.status === 'used')
    return (
      <Shell title={t('invitation.tautan-aktivasi-sudah-dipakai')}>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('invitation.tautan-untuk')} {invite.email} {t('invitation.di')} {c.name} {t('invitation.sudah-dipakai-dan-tidak-berlaku-lagi-masuk')}</p>
        <ToLogin />
      </Shell>
    );
  if (invite.status === 'expired')
    return (
      <Shell title={t('invitation.tautan-aktivasi-kedaluwarsa')}>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('invitation.tautan-untuk')} {invite.email} {t('invitation.berlaku-sampai-2')} {fmt.date(invite.expiresAt)}{t('invitation.minta-pemilik-bisnis')} {c.name} {t('invitation.meminta-tautan-baru-ke-tim-aequitas-tautan')}</p>
        <ToLogin />
      </Shell>
    );
  if (state === 'suspended' || state === 'ended')
    return (
      <Shell title={t('invitation.undangan-belum-bisa-diterima')}>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('invitation.langganan')} {c.name} {t('invitation.sedang')} {subscriptionLabel(t, state).toLowerCase()}{t('invitation.keanggotaan-baru-tidak-bisa-diterima-sampa')}</p>
        <Details invite={invite} company={c.name} />
        <ToLogin />
      </Shell>
    );
  if (!seatFree(s, invite.company))
    return (
      <Shell eyebrow={t('invitation.undangan-ke-p0', { p0: c.name })} title={t('invitation.kursi-penuh')}>
        <p className="mt-1.5 text-sm text-muted-foreground">
          {t('invitation.semua')} {s.seats[invite.company]} {t('invitation.kursi')} {c.name} {t('invitation.terpakai')}{seatsUsed(s, invite.company)} {t('invitation.akun-aktif-undangan-ini-belum-bisa-diterim')} {fmt.date(invite.expiresAt)}{t('invitation.buka-lagi-setelah-pemilik-bisnis-menonakti')} </p>
        <Details invite={invite} company={c.name} />
        <ToLogin />
      </Shell>
    );

  const eyebrow = t('invitation.tautan-aktivasi-dari-tim-aequitas-atas-p', { p0: c.owner.name });

  if (s.signedIn === invite.email)
    return (
      <Shell eyebrow={eyebrow} title={t('invitation.terima-undangan')}>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('invitation.anda-masuk-sebagai')} <span className="font-medium text-foreground">{invite.email}</span>{t('invitation.terima-keanggotaan')} {c.name}{t('invitation.email-saja-tidak-cukup-keanggotaan-aktif-h')}</p>
        <Details invite={invite} company={c.name} />
        <div className="mt-6 flex flex-wrap gap-3">
          <Button
            className="h-10"
            onClick={() => {
              if (!seatFree(s, invite.company)) return;
              acceptInvite(invite.token);
              toast(t('periodClose.prototipe-data-tidak-disimpan'), { description: t('invitation.undangan-diterima-anda-anggota-p0', { p0: c.name }) });
              router.push('/dashboard');
            }}
          >
            {t('invitation.terima-undangan')} </Button>
          <Button variant="ghost" className="h-10" onClick={() => update(() => ({ signedIn: null }))}>{t('invitation.keluar')}</Button>
        </div>
      </Shell>
    );

  return (
    <Shell eyebrow={eyebrow} title={t('invitation.aktifkan-akun')}>
      <p className="mt-1.5 text-sm text-muted-foreground">{t('invitation.anda-diberi-akses-ke')} {c.name}{t('invitation.tautan-ini-hanya-bisa-dipakai-sekali-oleh')} {invite.email}{t('invitation.bila-anda-sudah-punya-akun-aequitas-dengan')}</p>
      {s.signedIn && (
        <p role="alert" className="mt-4 rounded-md border border-warning/30 bg-warning-soft px-3 py-2.5 text-sm text-warning">
          {t('invitation.anda-masuk-sebagai')} {s.signedIn}{t('invitation.bukan')} {invite.email}{t('invitation.undangan-hanya-bisa-diterima-oleh-penerima')}{' '}
          <button type="button" className="font-medium underline underline-offset-2" onClick={() => update(() => ({ signedIn: null }))}>{t('invitation.keluar')}</button>
        </p>
      )}
      <Details invite={invite} company={c.name} />
      <form noValidate className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); setTried(true); if (!bad) update(() => ({ signedIn: invite.email })); }}>
        <Field label={t('invitation.buat-kata-sandi')} htmlFor="password" hint={!tried ? t('invitation.minimal-12-karakter') : undefined}>
          <Input id="password" type="password" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={tried && bad ? true : undefined} aria-describedby={tried && bad ? 'password-error' : undefined} className="h-10" />
          {tried && bad && <p id="password-error" className="text-xs text-destructive">{t('invitation.kata-sandi-minimal-12-karakter-sekarang')} {pw.length}.</p>}
        </Field>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" className="h-10">{t('invitation.aktifkan-akun')}</Button>
          <Button type="button" variant="ghost" className="h-10" onClick={() => router.push(`/login?invite=${invite.token}`)}>{t('invitation.sudah-punya-akun-masuk')}</Button>
        </div>
      </form>
    </Shell>
  );
}

function ApiAccept({ token }: { token: string }) {
  const t = useTranslations();

  const router = useRouter();
  const [preview, setPreview] = useState<{ company_name: string; email: string } | null | 'missing' | 'offline'>('missing');
  const [ready, setReady] = useState(false);
  const [pw, setPw] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!token) return;
    let cancel = false;
    api<{ company_name: string; email: string }>('/api/invitations/preview', {
      method: 'POST',
      body: JSON.stringify({ token }),
    })
      .then((row) => {
        if (!cancel) {
          setPreview(row);
          setReady(true);
        }
      })
      .catch((err: unknown) => {
        if (cancel) return;
        if (err instanceof ApiError && (err.status === 0 || err.status >= 500 || err.code === 'offline')) setPreview('offline');
        else setPreview('missing');
        setReady(true);
      });
    return () => {
      cancel = true;
    };
  }, [token]);
  if (!ready) {
    return (
      <Shell title={t('invitation.memuat-undangan')}>
        <p className="mt-2 text-sm text-muted-foreground">{t('invitation.memeriksa-tautan-aktivasi')}</p>
      </Shell>
    );
  }
  if (preview === 'offline') return <Invitation />;
  if (preview === 'missing' || preview === null || !token) {
    return (
      <Shell title={t('invitation.tautan-aktivasi-tidak-valid')}>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('invitation.tautan-ini-tidak-dikenal-sudah-diganti-ata')}</p>
        <ToLogin />
      </Shell>
    );
  }
  return (
    <Shell eyebrow={t('invitation.undangan-ke-p0', { p0: preview.company_name })} title={t('invitation.aktifkan-akun')}>
      <p className="mt-1.5 text-sm text-muted-foreground">{t('invitation.tautan-ini-untuk')} {preview.email}{t('invitation.buat-kata-sandi-untuk-menerima-undangan-ta')}</p>
      <form
        noValidate
        className="mt-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (pw.length < 12) return setError(t('errors.password_length'));
          setPending(true);
          setError(null);
          void api('/api/invitations/accept', { method: 'POST', body: JSON.stringify({ token, password: pw }) })
            .then(() => router.push('/login'))
            .catch((err: unknown) => setError(err instanceof ApiError ? err.message : t('errors.fallback')))
            .finally(() => setPending(false));
        }}
      >
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Field label={t('invitation.buat-kata-sandi')} htmlFor="password" hint={t('invitation.minimal-12-karakter')}>
          <Input id="password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className="h-10" />
        </Field>
        <Button type="submit" className="h-10" disabled={pending}>{t('invitation.aktifkan-akun')}</Button>
      </form>
    </Shell>
  );
}

function InviteRoute() {
  const token = useSearchParams().get('token') ?? '';
  return <ApiAccept token={token} />;
}

export default function AcceptInvitePage() {
  return (
    <Suspense fallback={null}>
      <InviteRoute />
    </Suspense>
  );
}
