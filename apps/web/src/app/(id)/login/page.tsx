'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { AlertCircle, MonitorSmartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { entries, accountByCode, customers, operators } from '@/lib/demo-data';
import { getStore, signInHere, update, useStore } from '@/lib/demo-store';
import { dateTime, num } from '@/lib/format';
import { api, ApiError, clearOtherDeviceMark, otherDevicePending, type Session } from '@/lib/api';
import { demoSwitcher } from '@/lib/demo-flag';
import { useSession } from '@/components/session-context';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';
import { LocaleSwitch } from '@/components/locale-switch';

const opening = entries[0];

/** Shown when a newer sign-in on another device ended this session (D-33). */
function OtherDeviceNotice() {
  const t = useTranslations();

  const fromQuery = useSearchParams().get('reason') === 'other-device';
  const [fromMark, setFromMark] = useState(false);
  useEffect(() => {
    if (!otherDevicePending()) return;
    setFromMark(true);
    clearOtherDeviceMark();
  }, []);
  if (!fromQuery && !fromMark) return null;
  return (
    <p role="status" className="mt-6 flex items-start gap-2 rounded-md border border-warning/30 bg-warning-soft px-3 py-2.5 text-sm text-warning">
      <MonitorSmartphone className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span><span className="font-medium">{t('login.akun-anda-masuk-di-perangkat-lain')}</span> {t('login.sesi-di-perangkat-ini-sudah-berakhir-bila-')}</span>
    </p>
  );
}

/** Demo login identities: members of the first company, plus operators (who land in the operator area). */
function identityOf(email: string) {
  const e = email.trim().toLowerCase();
  const op = operators.find((o) => o.email === e);
  if (op) return { id: op.id, operator: true };
  const m = getStore().members.find((x) => x.email === e && x.active);
  if (m) return { id: m.actor, operator: false };
  const inv = getStore().invites.find((i) => i.email === e && i.actor);
  return inv ? { id: inv.actor!, operator: false } : null;
}

/** Sign-in form; with ?invite=TOKEN it returns to that invitation for explicit acceptance (D-25). */
function SignInForm() {
  const t = useTranslations();
  const fmt = useFormat();

  const router = useRouter();
  const { adopt } = useSession();
  const inviteToken = useSearchParams().get('invite');
  const store = useStore();
  const invite = store.invites.find((i) => i.token === inviteToken);
  const [email, setEmail] = useState(invite?.email ?? '');
  const [pw, setPw] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmHere, setConfirmHere] = useState(false);
  const who = confirmHere ? identityOf(email) : null;
  const other = who ? store.sessions[who.id] : undefined;
  const finish = () => {
    const id = identityOf(email);
    if (id) signInHere(id.id, id.operator ? undefined : 'nsp');
    if (invite) {
      update(() => ({ signedIn: email.trim().toLowerCase() }));
      return router.push(`/invitation?token=${invite.token}`);
    }
    router.push(id?.operator ? '/admin' : '/dashboard');
  };
  return (
    <>
      {invite && (
        <p role="status" className="mt-6 rounded-md border border-primary/20 bg-accent px-3 py-2.5 text-sm text-accent-foreground">
          {t('login.masuk-sebagai')} <span className="font-medium">{invite.email}</span> {t('login.untuk-menerima-undangan-ke')} {customers.find((c) => c.id === invite.company)?.name}{t('login.setelah-masuk-anda-kembali-ke-undangan-unt')} </p>
      )}
      <form
        className="mt-8 space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!email.trim() || !pw) return setError(t('login.isi-email-dan-kata-sandi'));
          if (invite && email.trim().toLowerCase() !== invite.email) return setError(t('login.undangan-ini-untuk-p0-masuk-dengan-email', { p0: invite.email }));
          setError(null);
          setPending(true);
          void api('/api/login', { method: 'POST', body: JSON.stringify({ email, password: pw }) })
            .then(async () => {
              const session = await api<Session>('/api/session');
              flushSync(() => adopt(session));
              if (inviteToken) router.push(`/invitation?token=${inviteToken}`);
              else router.push(session.identity.kind === 'operator' ? '/admin' : '/dashboard');
            })
            .catch((err: unknown) => {
              if (err instanceof ApiError && err.code === 'offline' && demoSwitcher) {
                const id = identityOf(email);
                if (id && getStore().sessions[id.id]) setConfirmHere(true);
                else finish();
                return;
              }
              setError(err instanceof ApiError ? err.message : t('errors.fallback'));
            })
            .finally(() => setPending(false));
        }}
      >
        {error && (
          <p id="login-error" role="alert" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-danger-soft px-3 py-2.5 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            {error}
          </p>
        )}
        <div className="space-y-1.5">
          <label htmlFor="email" className="text-sm font-medium">{t('login.email')}</label>
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setConfirmHere(false); }} aria-invalid={error ? true : undefined} aria-describedby={error ? 'login-error' : undefined} className="h-10" />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between">
            <label htmlFor="password" className="text-sm font-medium">{t('login.kata-sandi')}</label>
            <Link href="/forgot-password" className="text-xs text-primary hover:underline">{t('login.lupa-kata-sandi')}</Link>
          </div>
          <Input id="password" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? 'login-error' : undefined} className="h-10" />
        </div>
        {confirmHere && other ? (
          <div role="alert" className="space-y-3 rounded-md border border-warning/30 bg-warning-soft p-3 text-sm">
            <p className="text-warning">
              <span className="font-medium">{t('login.masuk-di-sini-akan-mengeluarkan-sesi-di-pe')}</span> {t('login.akun-ini-sedang-masuk-di')} {other.device}{t('login.sekitar')} {other.place}{t('login.sejak')} {fmt.dateTime(other.since)}{t('login.setiap-akun-hanya-bisa-masuk-di-satu-peran')} </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="h-9" onClick={finish}>{t('login.masuk-di-sini')}</Button>
              <Button type="button" variant="ghost" className="h-9" onClick={() => setConfirmHere(false)}>{t('login.batal')}</Button>
            </div>
          </div>
        ) : (
          <Button type="submit" className="h-10 w-full" disabled={pending}>{t('login.masuk')}</Button>
        )}
      </form>
    </>
  );
}

export default function LandingPage() {
  const t = useTranslations();

  return (
    <main className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="flex flex-col justify-between gap-12 px-6 py-8 sm:px-12 lg:py-12">
        <div className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
          <svg viewBox="0 0 24 24" className="size-6 text-primary" aria-hidden>
            <path d="M12 3v17M5 20h14M4 8h16" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
            <path d="M4 8l-2.5 6h5L4 8zM20 8l-2.5 6h5L20 8z" fill="currentColor" opacity=".9" />
          </svg>
          {t('login.aequitas')}
          <LocaleSwitch className="ml-auto text-sm" />
        </div>

        <div className="w-full max-w-sm">
          <h1 className="text-3xl font-semibold tracking-tight">{t('login.masuk-ke-pembukuan')}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {t('login.jurnal-buku-besar-dan-laporan-sak-emkm-unt')} </p>
          <Suspense fallback={null}>
            <OtherDeviceNotice />
          </Suspense>
          <Suspense fallback={null}>
            <SignInForm />
          </Suspense>
          <p className="mt-5 text-sm text-muted-foreground">
            {t('login.punya-tautan-aktivasi-buka-tautan-dari-ema')} </p>
          <p className="mt-2 text-sm text-muted-foreground">
            {t('login.akun-dibuat-oleh-tim-aequitas-untuk-pelang')} </p>
          {demoSwitcher && (
            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              {t('login.mode-demo-aktif-bila-api-tidak-berjalan-to')} </p>
          )}
        </div>

        <p className="text-xs text-muted-foreground">{t('login.pembukuan-wajib-dalam-bahasa-indonesia-dan')}</p>
      </section>

      <section aria-label={t('login.contoh-jurnal')} className="hidden items-center justify-center border-l bg-card px-12 lg:flex">
        <figure className="w-full max-w-md">
          <figcaption className="mb-5 text-sm text-muted-foreground">{t('login.setiap-jurnal-seimbang-sebelum-bisa-dipost')}</figcaption>
          <div className="rounded-lg border">
            <div className="flex items-baseline justify-between border-b px-5 py-3.5">
              <span className="num text-sm font-medium">{opening.id}</span>
              <span className="text-sm text-muted-foreground">{t('login.1-des-2026')}</span>
            </div>
            <table className="w-full text-sm">
              <caption className="sr-only">{t('login.baris-jurnal')} {opening.id}</caption>
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th scope="col" className="px-5 py-2.5 text-left font-normal">{t('login.akun')}</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-normal">{t('login.debit')}</th>
                  <th scope="col" className="px-5 py-2.5 text-right font-normal">{t('login.kredit')}</th>
                </tr>
              </thead>
              <tbody>
                {opening.lines.map((l) => (
                  <tr key={l.account} className="border-t">
                    <td className={l.credit ? 'py-3 pr-3 pl-10' : 'px-5 py-3'}>{accountByCode(l.account).name}</td>
                    <td className="num px-3 py-3 text-right">{l.debit ? num(l.debit) : ''}</td>
                    <td className="num px-5 py-3 text-right">{l.credit ? num(l.credit) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex items-center justify-between border-t bg-accent px-5 py-3 text-sm text-accent-foreground">
              <span className="font-medium">{t('login.seimbang')}</span>
              <span className="num">{t('login.rp')} {num(20_000_000)} {t('login.rp-2')} {num(20_000_000)}</span>
            </div>
          </div>
        </figure>
      </section>
    </main>
  );
}
