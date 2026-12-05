'use client';

import { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, PageHeader, Panel, Pill } from '@/components/kit';
import { companies, members, roleLabel } from '@/lib/demo-data';

export default function ProfilePage() {
  const { actorId, actorName, fakeSave } = useDemo();
  const me = members.find((m) => m.actor === actorId)!;
  const [pw, setPw] = useState({ old: '', next: '', again: '' });
  const [tried, setTried] = useState(false);
  const pwProblem = !pw.old ? 'Isi kata sandi lama.' : pw.next.length < 12 ? 'Kata sandi baru minimal 12 karakter.' : pw.next !== pw.again ? 'Konfirmasi kata sandi tidak sama.' : null;
  return (
    <>
      <PageHeader title="Profil akun" description="Data akun Anda berlaku di semua perusahaan. Peran diatur per perusahaan oleh Admin." />
      <div className="grid max-w-4xl grid-cols-1 gap-6">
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
                <span className="flex flex-wrap gap-1.5">{(i === 0 ? me.roles : ['admin' as const]).map((r) => <Pill key={r}>{roleLabel(r)}</Pill>)}</span>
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
