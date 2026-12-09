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

const opening = entries[0];

/** Shown when a newer sign-in on another device ended this session (D-33). */
function OtherDeviceNotice() {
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
      <span><span className="font-medium">Akun Anda masuk di perangkat lain.</span> Sesi di perangkat ini sudah berakhir. Bila itu bukan Anda, masuk lalu ganti kata sandi.</span>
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
          Masuk sebagai <span className="font-medium">{invite.email}</span> untuk menerima undangan ke {customers.find((c) => c.id === invite.company)?.name}. Setelah masuk, Anda kembali ke undangan untuk menerimanya.
        </p>
      )}
      <form
        className="mt-8 space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!email.trim() || !pw) return setError('Isi email dan kata sandi.');
          if (invite && email.trim().toLowerCase() !== invite.email) return setError(`Undangan ini untuk ${invite.email}. Masuk dengan email itu.`);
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
              setError(err instanceof ApiError ? err.message : 'Permintaan gagal. Coba lagi.');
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
          <label htmlFor="email" className="text-sm font-medium">Email</label>
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setConfirmHere(false); }} aria-invalid={error ? true : undefined} aria-describedby={error ? 'login-error' : undefined} className="h-10" />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between">
            <label htmlFor="password" className="text-sm font-medium">Kata sandi</label>
            <Link href="/forgot-password" className="text-xs text-primary hover:underline">Lupa kata sandi?</Link>
          </div>
          <Input id="password" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? 'login-error' : undefined} className="h-10" />
        </div>
        {confirmHere && other ? (
          <div role="alert" className="space-y-3 rounded-md border border-warning/30 bg-warning-soft p-3 text-sm">
            <p className="text-warning">
              <span className="font-medium">Masuk di sini akan mengeluarkan sesi di perangkat lain.</span> Akun ini sedang masuk di {other.device}, sekitar {other.place}, sejak {dateTime(other.since)}. Setiap akun hanya bisa masuk di satu perangkat.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="h-9" onClick={finish}>Masuk di sini</Button>
              <Button type="button" variant="ghost" className="h-9" onClick={() => setConfirmHere(false)}>Batal</Button>
            </div>
          </div>
        ) : (
          <Button type="submit" className="h-10 w-full" disabled={pending}>Masuk</Button>
        )}
      </form>
    </>
  );
}

export default function LandingPage() {
  return (
    <main className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="flex flex-col justify-between gap-12 px-6 py-8 sm:px-12 lg:py-12">
        <div className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
          <svg viewBox="0 0 24 24" className="size-6 text-primary" aria-hidden>
            <path d="M12 3v17M5 20h14M4 8h16" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
            <path d="M4 8l-2.5 6h5L4 8zM20 8l-2.5 6h5L20 8z" fill="currentColor" opacity=".9" />
          </svg>
          Aequitas
        </div>

        <div className="w-full max-w-sm">
          <h1 className="text-3xl font-semibold tracking-tight">Masuk ke pembukuan</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Jurnal, buku besar dan laporan SAK EMKM untuk usaha Anda, dalam Rupiah dan Bahasa Indonesia.
          </p>
          <Suspense fallback={null}>
            <OtherDeviceNotice />
          </Suspense>
          <Suspense fallback={null}>
            <SignInForm />
          </Suspense>
          <p className="mt-5 text-sm text-muted-foreground">
            Punya tautan aktivasi? Buka tautan dari email Anda.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Akun dibuat oleh tim Aequitas untuk pelanggan berlangganan. Permintaan akses segera hadir.
          </p>
          {demoSwitcher && (
            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              Mode demo aktif. Bila API tidak berjalan, tombol Masuk membuka data contoh.
            </p>
          )}
        </div>

        <p className="text-xs text-muted-foreground">Pembukuan wajib dalam Bahasa Indonesia dan Rupiah (UU KUP Pasal 28).</p>
      </section>

      <section aria-label="Contoh jurnal" className="hidden items-center justify-center border-l bg-card px-12 lg:flex">
        <figure className="w-full max-w-md">
          <figcaption className="mb-5 text-sm text-muted-foreground">Setiap jurnal seimbang sebelum bisa diposting.</figcaption>
          <div className="rounded-lg border">
            <div className="flex items-baseline justify-between border-b px-5 py-3.5">
              <span className="num text-sm font-medium">{opening.id}</span>
              <span className="text-sm text-muted-foreground">1 Des 2026</span>
            </div>
            <table className="w-full text-sm">
              <caption className="sr-only">Baris jurnal {opening.id}</caption>
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th scope="col" className="px-5 py-2.5 text-left font-normal">Akun</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-normal">Debit</th>
                  <th scope="col" className="px-5 py-2.5 text-right font-normal">Kredit</th>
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
              <span className="font-medium">Seimbang</span>
              <span className="num">Rp {num(20_000_000)} = Rp {num(20_000_000)}</span>
            </div>
          </div>
        </figure>
      </section>
    </main>
  );
}
