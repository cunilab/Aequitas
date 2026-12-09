'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, Pill } from '@/components/kit';
import { customers, roleLabel, SUBSCRIPTION_LABEL, type Invite } from '@/lib/demo-data';
import { acceptInvite, seatFree, seatsUsed, update, useStore } from '@/lib/demo-store';
import { date, dateTime } from '@/lib/format';
import { api, ApiError } from '@/lib/api';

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
  return (
    <div className="mt-6 rounded-lg border bg-card p-5 text-sm">
      <dl className="grid grid-cols-[110px_1fr] gap-y-2.5">
        <dt className="text-muted-foreground">Perusahaan</dt><dd>{company}</dd>
        <dt className="text-muted-foreground">Untuk</dt><dd className="break-all">{invite.name}, {invite.email}</dd>
        <dt className="text-muted-foreground">Peran</dt><dd className="flex flex-wrap gap-1.5">{invite.roles.map((r) => <Pill key={r}>{roleLabel(r)}</Pill>)}</dd>
        <dt className="text-muted-foreground">Berlaku sampai</dt><dd className="num">{dateTime(invite.expiresAt)}</dd>
      </dl>
    </div>
  );
}

const toLogin = <Link href="/login" className="mt-6 inline-flex h-10 items-center rounded-md border px-4 text-sm font-medium hover:bg-muted">Ke halaman masuk</Link>;

/** Operator-issued activation link (D-25): only a matching, valid, single-use token, accepted explicitly by its recipient. */
function Invitation() {
  const router = useRouter();
  const token = useSearchParams().get('token');
  const s = useStore();
  const invite = s.invites.find((i) => i.token === token);
  const [pw, setPw] = useState('');
  const [tried, setTried] = useState(false);
  const bad = pw.length < 12;

  if (!invite)
    return (
      <Shell title="Tautan aktivasi tidak valid">
        <p className="mt-1.5 text-sm text-muted-foreground">Tautan ini tidak dikenal atau tidak lengkap. Buka tautan dari email aktivasi Anda. Bila masih gagal, minta pemilik bisnis perusahaan Anda meminta tautan baru ke tim Aequitas.</p>
        {toLogin}
      </Shell>
    );

  const c = customers.find((x) => x.id === invite.company)!;
  const state = s.sub[invite.company];
  if (invite.status === 'used')
    return (
      <Shell title="Tautan aktivasi sudah dipakai">
        <p className="mt-1.5 text-sm text-muted-foreground">Tautan untuk {invite.email} di {c.name} sudah dipakai dan tidak berlaku lagi. Masuk dengan email itu.</p>
        {toLogin}
      </Shell>
    );
  if (invite.status === 'expired')
    return (
      <Shell title="Tautan aktivasi kedaluwarsa">
        <p className="mt-1.5 text-sm text-muted-foreground">Tautan untuk {invite.email} berlaku sampai {date(invite.expiresAt)}. Minta pemilik bisnis {c.name} meminta tautan baru ke tim Aequitas; tautan lama tidak bisa dipakai lagi.</p>
        {toLogin}
      </Shell>
    );
  if (state === 'suspended' || state === 'ended')
    return (
      <Shell title="Undangan belum bisa diterima">
        <p className="mt-1.5 text-sm text-muted-foreground">Langganan {c.name} sedang {SUBSCRIPTION_LABEL[state].toLowerCase()}. Keanggotaan baru tidak bisa diterima sampai langganan aktif kembali.</p>
        <Details invite={invite} company={c.name} />
        {toLogin}
      </Shell>
    );
  if (!seatFree(s, invite.company))
    return (
      <Shell eyebrow={`Undangan ke ${c.name}`} title="Kursi penuh">
        <p className="mt-1.5 text-sm text-muted-foreground">
          Semua {s.seats[invite.company]} kursi {c.name} terpakai ({seatsUsed(s, invite.company)} akun aktif). Undangan ini belum bisa diterima. Tautannya tetap berlaku sampai {date(invite.expiresAt)}: buka lagi setelah pemilik bisnis menonaktifkan akun lain atau tim Aequitas menaikkan batas kursi.
        </p>
        <Details invite={invite} company={c.name} />
        {toLogin}
      </Shell>
    );

  const eyebrow = `Tautan aktivasi dari tim Aequitas, atas permintaan pemilik bisnis ${c.owner.name}`;

  if (s.signedIn === invite.email)
    return (
      <Shell eyebrow={eyebrow} title="Terima undangan">
        <p className="mt-1.5 text-sm text-muted-foreground">Anda masuk sebagai <span className="font-medium text-foreground">{invite.email}</span>. Terima keanggotaan {c.name}? Email saja tidak cukup; keanggotaan aktif hanya setelah Anda menerimanya di sini.</p>
        <Details invite={invite} company={c.name} />
        <div className="mt-6 flex flex-wrap gap-3">
          <Button
            className="h-10"
            onClick={() => {
              if (!seatFree(s, invite.company)) return;
              acceptInvite(invite.token);
              toast('Prototipe: data tidak disimpan', { description: `Undangan diterima. Anda anggota ${c.name}.` });
              router.push('/dashboard');
            }}
          >
            Terima undangan
          </Button>
          <Button variant="ghost" className="h-10" onClick={() => update(() => ({ signedIn: null }))}>Keluar</Button>
        </div>
      </Shell>
    );

  return (
    <Shell eyebrow={eyebrow} title="Aktifkan akun">
      <p className="mt-1.5 text-sm text-muted-foreground">Anda diberi akses ke {c.name}. Tautan ini hanya bisa dipakai sekali, oleh {invite.email}. Bila Anda sudah punya akun Aequitas dengan email itu, masuk dulu; undangan ini tetap menunggu Anda.</p>
      {s.signedIn && (
        <p role="alert" className="mt-4 rounded-md border border-warning/30 bg-warning-soft px-3 py-2.5 text-sm text-warning">
          Anda masuk sebagai {s.signedIn}, bukan {invite.email}. Undangan hanya bisa diterima oleh penerimanya.{' '}
          <button type="button" className="font-medium underline underline-offset-2" onClick={() => update(() => ({ signedIn: null }))}>Keluar</button>
        </p>
      )}
      <Details invite={invite} company={c.name} />
      <form noValidate className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); setTried(true); if (!bad) update(() => ({ signedIn: invite.email })); }}>
        <Field label="Buat kata sandi" htmlFor="password" hint={!tried ? 'Minimal 12 karakter.' : undefined}>
          <Input id="password" type="password" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={tried && bad ? true : undefined} aria-describedby={tried && bad ? 'password-error' : undefined} className="h-10" />
          {tried && bad && <p id="password-error" className="text-xs text-destructive">Kata sandi minimal 12 karakter. Sekarang {pw.length}.</p>}
        </Field>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" className="h-10">Aktifkan akun</Button>
          <Button type="button" variant="ghost" className="h-10" onClick={() => router.push(`/login?invite=${invite.token}`)}>Sudah punya akun? Masuk</Button>
        </div>
      </form>
    </Shell>
  );
}

function ApiAccept({ token }: { token: string }) {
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
      <Shell title="Memuat undangan">
        <p className="mt-2 text-sm text-muted-foreground">Memeriksa tautan aktivasi.</p>
      </Shell>
    );
  }
  if (preview === 'offline') return <Invitation />;
  if (preview === 'missing' || preview === null || !token) {
    return (
      <Shell title="Tautan aktivasi tidak valid">
        <p className="mt-1.5 text-sm text-muted-foreground">Tautan ini tidak dikenal, sudah diganti, atau sudah lewat 4 jam. Minta tautan baru.</p>
        {toLogin}
      </Shell>
    );
  }
  return (
    <Shell eyebrow={`Undangan ke ${preview.company_name}`} title="Aktifkan akun">
      <p className="mt-1.5 text-sm text-muted-foreground">Tautan ini untuk {preview.email}. Buat kata sandi untuk menerima undangan. Tautan hanya berlaku sekali.</p>
      <form
        noValidate
        className="mt-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (pw.length < 12) return setError('Kata sandi minimal 12 karakter.');
          setPending(true);
          setError(null);
          void api('/api/invitations/accept', { method: 'POST', body: JSON.stringify({ token, password: pw }) })
            .then(() => router.push('/login'))
            .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Permintaan gagal. Coba lagi.'))
            .finally(() => setPending(false));
        }}
      >
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Field label="Buat kata sandi" htmlFor="password" hint="Minimal 12 karakter.">
          <Input id="password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className="h-10" />
        </Field>
        <Button type="submit" className="h-10" disabled={pending}>Aktifkan akun</Button>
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
