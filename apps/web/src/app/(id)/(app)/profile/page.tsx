'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, MonitorSmartphone, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ConfirmAction } from '@/components/confirm';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, Notice, PageHeader, Panel, Pill } from '@/components/kit';
import { companies, roleLabel } from '@/lib/demo-data';
import { appendTrail, update, useStore } from '@/lib/demo-store';
import { dateTime } from '@/lib/format';
import { api, ApiError } from '@/lib/api';

// Decorative stand-in for the enrolment QR code (prototype only).
const QR = Array.from({ length: 21 * 21 }, (_, i) => ((i * 7919) % 13 < 6 ? 1 : 0));

function TwoStep() {
  const { role, isOwner, fakeSave } = useDemo();
  const [stage, setStage] = useState<'off' | 'setup' | 'on'>('off');
  const [code, setCode] = useState('');
  const [tried, setTried] = useState(false);
  const required = role === 'manager';
  return (
    <Panel
      title="Autentikasi dua langkah"
      description="Kode dari aplikasi autentikator setiap kali masuk, dan lagi untuk langkah penting seperti memberi akses dukungan, alih kepemilikan dan ekspor lengkap."
      action={stage === 'on' ? <Pill tone="accent"><ShieldCheck className="size-3" aria-hidden /> Aktif</Pill> : <Pill tone={required ? 'warning' : 'muted'}>{required ? 'Wajib, belum dipasang' : 'Belum dipasang'}</Pill>}
    >
      {stage === 'off' && (
        <div className="space-y-4">
          {required && <Notice>Autentikasi dua langkah wajib untuk Manajer{isOwner ? ' dan pemilik bisnis' : ''}. Pasang sekarang agar akses Anda tidak dibatasi.</Notice>}
          <Button className="h-9" onClick={() => setStage('setup')}>Pasang autentikasi dua langkah</Button>
        </div>
      )}
      {stage === 'setup' && (
        <ol className="grid gap-6 text-sm md:grid-cols-[auto_minmax(0,1fr)]">
          <li className="space-y-2">
            <p className="font-medium">1. Pindai kode ini dengan aplikasi autentikator</p>
            <div className="grid size-44 grid-cols-[repeat(21,1fr)] gap-0 rounded-md border bg-white p-2" role="img" aria-label="Kode QR untuk aplikasi autentikator (contoh)">
              {QR.map((b, i) => <span key={i} className={b ? 'bg-foreground' : ''} />)}
            </div>
            <p className="text-xs text-muted-foreground">Tidak bisa memindai? Ketik kunci <span className="num font-medium text-foreground">JBSW Y3DP EHPK 3PXP</span></p>
          </li>
          <li className="space-y-3">
            <p className="font-medium">2. Masukkan kode 6 digit dari aplikasi</p>
            <Field label="Kode autentikator" htmlFor="mfa-code">
              <Input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} aria-invalid={tried && code.length !== 6 ? true : undefined} className="num block h-9 w-40 bg-card tracking-[0.3em]" />
            </Field>
            {tried && code.length !== 6 && <p className="text-xs text-destructive">Masukkan 6 digit dari aplikasi autentikator.</p>}
            <p className="text-xs text-muted-foreground">Setelah aktif, Anda mendapat 10 kode pemulihan sekali pakai. Simpan di tempat aman; tim Aequitas tidak bisa melihatnya.</p>
            <div className="flex gap-2">
              <Button className="h-9" onClick={() => { setTried(true); if (code.length === 6) { setStage('on'); fakeSave(undefined, 'Autentikasi dua langkah akan diaktifkan.'); } }}>Aktifkan</Button>
              <Button variant="ghost" className="h-9" onClick={() => setStage('off')}>Batal</Button>
            </div>
          </li>
        </ol>
      )}
      {stage === 'on' && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="text-muted-foreground">Aktif dengan aplikasi autentikator. 10 kode pemulihan tersisa.</p>
          <Button variant="outline" className="h-9" onClick={() => fakeSave(undefined, 'Kode pemulihan baru akan dibuat; kode lama tidak berlaku.')}>Buat ulang kode pemulihan</Button>
        </div>
      )}
    </Panel>
  );
}

function DemoProfile() {
  const { actorId, actorName, fakeSave, company, opAllowed } = useDemo();
  const store = useStore();
  const me = store.members.find((m) => m.actor === actorId)!;
  // The same device session the owner list and the sign-in warning show for this login (D-33).
  const session = store.sessions[actorId];
  const signIns = store.signIns[actorId] ?? [];
  const [pw, setPw] = useState({ old: '', next: '', again: '' });
  const [tried, setTried] = useState(false);
  const pwProblem = !pw.old ? 'Isi kata sandi lama.' : pw.next.length < 12 ? 'Kata sandi baru minimal 12 karakter.' : pw.next !== pw.again ? 'Konfirmasi kata sandi tidak sama.' : null;
  return (
    <>
      <PageHeader title="Profil akun" description="Data akun Anda berlaku di semua perusahaan. Peran diatur per perusahaan oleh Manajer." />
      <div className="grid max-w-4xl grid-cols-1 gap-6">
        <TwoStep />
        <Panel title="Sesi" description="Akun hanya bisa masuk di satu perangkat. Masuk di perangkat lain mengakhiri sesi ini." flush>
          <div className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
            <div className="flex items-start gap-3">
              <MonitorSmartphone className="mt-0.5 size-5 text-muted-foreground" aria-hidden />
              <div className="text-sm">
                {session ? (
                  <>
                    <p className="flex items-center gap-2 font-medium">{session.device}, {session.place} <Pill tone="accent">Perangkat ini</Pill></p>
                    <p className="num text-xs text-muted-foreground">Masuk {dateTime(session.since)}</p>
                  </>
                ) : (
                  <p className="text-muted-foreground">Tidak ada sesi aktif untuk akun ini.</p>
                )}
              </div>
            </div>
            <ConfirmAction
              variant="outline"
              allowed={!session ? { ok: false, reason: 'Tidak ada sesi aktif.' } : opAllowed('revoke-session')}
              label="Cabut"
              title="Cabut sesi ini?"
              description="Anda keluar dari perangkat ini di semua perusahaan. Pencabutan dicatat di jejak audit."
              confirmLabel="Cabut sesi"
              onConfirm={() => {
                update((x) => ({ sessions: { ...x.sessions, [actorId]: undefined }, members: x.members.map((m) => (m.actor === actorId ? { ...m, session: undefined } : m)) }));
                appendTrail(company.id, { actor: actorId, action: 'MEMBERSHIP', target: actorName, summary: `Sesi di ${session!.device} dicabut oleh pemiliknya` });
                fakeSave('/login', 'Sesi dicabut.');
              }}
            />
          </div>
          <div className="px-5 py-4">
            <h3 className="mb-2 text-sm font-medium">Riwayat masuk terakhir</h3>
            <ul className="divide-y text-sm">
              {signIns.map((x, i) => (
                <li key={`${x.at}-${i}`} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2">
                  <span>{x.device}, {x.place}<span className="block text-xs text-muted-foreground">{x.outcome}</span></span>
                  <span className="num text-xs text-muted-foreground">{dateTime(x.at)}</span>
                </li>
              ))}
            </ul>
          </div>
        </Panel>
        <Panel title="Data diri">
          <form className="grid gap-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); fakeSave(undefined, 'Profil akan disimpan.'); }}>
            <Field label="Nama lengkap" htmlFor="name"><Input id="name" defaultValue={actorName} className="h-9 bg-card" /></Field>
            <Field label="Email" htmlFor="email" hint="Email dipakai untuk masuk. Mengubahnya memerlukan verifikasi."><Input id="email" type="email" defaultValue={me.email} className="h-9 bg-card" /></Field>
            <div className="sm:col-span-2"><GuardedButton type="submit" allowed={{ ok: true }}>Simpan profil</GuardedButton></div>
          </form>
        </Panel>
        <Panel title="Keanggotaan" flush>
          <ul className="divide-y text-sm">
            {companies.map((c, i) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <span className="font-medium">{c.name}</span>
                <span className="flex flex-wrap gap-1.5">{(i === 0 ? me.roles : ['manager' as const]).map((r) => <Pill key={r}>{roleLabel(r)}</Pill>)}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Ganti kata sandi">
          <form
            noValidate
            className="grid gap-5 sm:grid-cols-3"
            onSubmit={(e) => { e.preventDefault(); setTried(true); if (!pwProblem) fakeSave(undefined, 'Kata sandi akan diganti.'); }}
          >
            <Field label="Kata sandi lama" htmlFor="current-password"><Input id="current-password" type="password" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} className="h-9 bg-card" /></Field>
            <Field label="Kata sandi baru" htmlFor="new-password" hint="Minimal 12 karakter."><Input id="new-password" type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} className="h-9 bg-card" /></Field>
            <Field label="Ulangi kata sandi baru" htmlFor="confirm-password"><Input id="confirm-password" type="password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} className="h-9 bg-card" /></Field>
            {tried && pwProblem && <p className="flex items-center gap-2 text-sm text-destructive sm:col-span-3"><AlertCircle className="size-4" aria-hidden />{pwProblem}</p>}
            <div className="sm:col-span-3"><GuardedButton type="submit" allowed={{ ok: true }}>Ganti kata sandi</GuardedButton></div>
          </form>
        </Panel>
      </div>
    </>
  );
}

function LiveProfile() {
  const { session, logout, refreshSession } = useDemo();
  const [signIns, setSignIns] = useState<{ id: string; at: string; user_agent: string; approximate_place: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancel = false;
    api<{ sign_ins: { id: string; at: string; user_agent: string; approximate_place: string }[] }>('/api/profile/sign-ins')
      .then((body) => {
        if (!cancel) setSignIns(body.sign_ins ?? []);
      })
      .catch((err: unknown) => {
        if (!cancel) setError(err instanceof ApiError ? err.message : 'Permintaan gagal. Coba lagi.');
      });
    return () => {
      cancel = true;
    };
  }, []);
  const me = session?.identity;
  return (
    <>
      <PageHeader title="Profil akun" description="Sesi ini dan riwayat masuk akun Anda." />
      <div className="grid max-w-4xl gap-6">
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Panel title="Data diri">
          <p className="text-sm font-medium">{me?.name}</p>
          <p className="text-sm text-muted-foreground">{me?.email}</p>
        </Panel>
        <Panel title="Sesi" description="Akun hanya bisa masuk di satu perangkat. Masuk di perangkat lain mengakhiri sesi ini.">
          <p className="mb-3 text-sm">Perangkat ini sedang masuk{session?.company ? ` di ${session.company.name}` : ''}.</p>
          <Button
            variant="outline"
            className="h-9"
            onClick={() => {
              void logout().then(() => refreshSession());
            }}
          >
            Keluar
          </Button>
        </Panel>
        <Panel title="Riwayat masuk terakhir" flush>
          <ul className="divide-y text-sm">
            {signIns.map((item) => (
              <li key={item.id} className="flex flex-wrap justify-between gap-2 px-5 py-3">
                <span>{item.user_agent || 'Perangkat'}, {item.approximate_place || 'unknown'}</span>
                <span className="num text-xs text-muted-foreground">{item.at}</span>
              </li>
            ))}
            {!signIns.length && <li className="px-5 py-6 text-sm text-muted-foreground">Belum ada riwayat masuk.</li>}
          </ul>
        </Panel>
        <Panel title="Keanggotaan" flush>
          <ul className="divide-y text-sm">
            {(session?.companies ?? []).map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <span className="font-medium">{item.name}</span>
                <span className="flex flex-wrap gap-1.5">{item.roles.map((role) => <Pill key={role}>{role}</Pill>)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}

export default function ProfilePage() {
  const { live } = useDemo();
  return live ? <LiveProfile /> : <DemoProfile />;
}
