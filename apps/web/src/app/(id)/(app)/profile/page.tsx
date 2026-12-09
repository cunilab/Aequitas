'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, MonitorSmartphone, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ConfirmAction } from '@/components/confirm';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, Notice, PageHeader, Panel, Pill } from '@/components/kit';
import { companies } from '@/lib/demo-data';
import { roleLabel } from '@/i18n/labels';
import { appendTrail, update, useStore } from '@/lib/demo-store';
import { dateTime } from '@/lib/format';
import { api, ApiError } from '@/lib/api';
import { LocaleSwitch } from '@/components/locale-switch';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

// Decorative stand-in for the enrolment QR code (prototype only).
const QR = Array.from({ length: 21 * 21 }, (_, i) => ((i * 7919) % 13 < 6 ? 1 : 0));

function TwoStep() {
  const t = useTranslations();

  const { role, isOwner, fakeSave } = useDemo();
  const [stage, setStage] = useState<'off' | 'setup' | 'on'>('off');
  const [code, setCode] = useState('');
  const [tried, setTried] = useState(false);
  const required = role === 'manager';
  return (
    <Panel
      title={t('profile.autentikasi-dua-langkah')}
      description={t('profile.kode-dari-aplikasi-autentikator-setiap-kal')}
      action={stage === 'on' ? <Pill tone="accent"><ShieldCheck className="size-3" aria-hidden /> {t('profile.aktif')}</Pill> : <Pill tone={required ? 'warning' : 'muted'}>{required ? t('profile.wajib-belum-dipasang') : t('profile.belum-dipasang')}</Pill>}
    >
      {stage === 'off' && (
        <div className="space-y-4">
          {required && <Notice>{t('profile.autentikasi-dua-langkah-wajib-untuk-manaje')}{isOwner ? t('profile.dan-pemilik-bisnis') : ''}{t('profile.pasang-sekarang-agar-akses-anda-tidak-diba')}</Notice>}
          <Button className="h-9" onClick={() => setStage('setup')}>{t('profile.pasang-autentikasi-dua-langkah')}</Button>
        </div>
      )}
      {stage === 'setup' && (
        <ol className="grid gap-6 text-sm md:grid-cols-[auto_minmax(0,1fr)]">
          <li className="space-y-2">
            <p className="font-medium">{t('profile.1-pindai-kode-ini-dengan-aplikasi-autentik')}</p>
            <div className="grid size-44 grid-cols-[repeat(21,1fr)] gap-0 rounded-md border bg-white p-2" role="img" aria-label={t('profile.kode-qr-untuk-aplikasi-autentikator-contoh')}>
              {QR.map((b, i) => <span key={i} className={b ? 'bg-foreground' : ''} />)}
            </div>
            <p className="text-xs text-muted-foreground">{t('profile.tidak-bisa-memindai-ketik-kunci')} <span className="num font-medium text-foreground">{t('profile.jbsw-y3dp-ehpk-3pxp')}</span></p>
          </li>
          <li className="space-y-3">
            <p className="font-medium">{t('profile.2-masukkan-kode-6-digit-dari-aplikasi')}</p>
            <Field label={t('profile.kode-autentikator')} htmlFor="mfa-code">
              <Input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} aria-invalid={tried && code.length !== 6 ? true : undefined} className="num block h-9 w-40 bg-card tracking-[0.3em]" />
            </Field>
            {tried && code.length !== 6 && <p className="text-xs text-destructive">{t('profile.masukkan-6-digit-dari-aplikasi-autentikato')}</p>}
            <p className="text-xs text-muted-foreground">{t('profile.setelah-aktif-anda-mendapat-10-kode-pemuli')}</p>
            <div className="flex gap-2">
              <Button className="h-9" onClick={() => { setTried(true); if (code.length === 6) { setStage('on'); fakeSave(undefined, t('profile.autentikasi-dua-langkah-akan-diaktifkan')); } }}>{t('profile.aktifkan')}</Button>
              <Button variant="ghost" className="h-9" onClick={() => setStage('off')}>{t('profile.batal')}</Button>
            </div>
          </li>
        </ol>
      )}
      {stage === 'on' && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="text-muted-foreground">{t('profile.aktif-dengan-aplikasi-autentikator-10-kode')}</p>
          <Button variant="outline" className="h-9" onClick={() => fakeSave(undefined, t('profile.kode-pemulihan-baru-akan-dibuat-kode-lama'))}>{t('profile.buat-ulang-kode-pemulihan')}</Button>
        </div>
      )}
    </Panel>
  );
}

function DemoProfile() {
  const t = useTranslations();
  const fmt = useFormat();

  const { actorId, actorName, fakeSave, company, opAllowed } = useDemo();
  const store = useStore();
  const me = store.members.find((m) => m.actor === actorId)!;
  // The same device session the owner list and the sign-in warning show for this login (D-33).
  const session = store.sessions[actorId];
  const signIns = store.signIns[actorId] ?? [];
  const [pw, setPw] = useState({ old: '', next: '', again: '' });
  const [tried, setTried] = useState(false);
  const pwProblem = !pw.old ? t('profile.isi-kata-sandi-lama') : pw.next.length < 12 ? t('profile.kata-sandi-baru-minimal-12-karakter') : pw.next !== pw.again ? t('profile.konfirmasi-kata-sandi-tidak-sama') : null;
  return (
    <>
      <PageHeader title={t('profile.profil-akun')} description={t('profile.data-akun-anda-berlaku-di-semua-perusahaan')} />
      <Panel title={t('profile.bahasa')} description={t('profile.bahasa-berlaku-untuk-akun-anda-di-semua-perus')}>
        <LocaleSwitch className="text-sm" />
      </Panel>
      <div className="grid max-w-4xl grid-cols-1 gap-6">
        <TwoStep />
        <Panel title={t('profile.sesi')} description={t('profile.akun-hanya-bisa-masuk-di-satu-perangkat-ma')} flush>
          <div className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
            <div className="flex items-start gap-3">
              <MonitorSmartphone className="mt-0.5 size-5 text-muted-foreground" aria-hidden />
              <div className="text-sm">
                {session ? (
                  <>
                    <p className="flex items-center gap-2 font-medium">{session.device}, {session.place} <Pill tone="accent">{t('profile.perangkat-ini')}</Pill></p>
                    <p className="num text-xs text-muted-foreground">{t('profile.masuk')} {fmt.dateTime(session.since)}</p>
                  </>
                ) : (
                  <p className="text-muted-foreground">{t('profile.tidak-ada-sesi-aktif-untuk-akun-ini')}</p>
                )}
              </div>
            </div>
            <ConfirmAction
              variant="outline"
              allowed={!session ? { ok: false, reason: t('settingsUsers.tidak-ada-sesi-aktif') } : opAllowed('revoke-session')}
              label={t('profile.cabut')}
              title={t('profile.cabut-sesi-ini')}
              description={t('profile.anda-keluar-dari-perangkat-ini-di-semua-pe')}
              confirmLabel={t('settingsUsers.cabut-sesi')}
              onConfirm={() => {
                update((x) => ({ sessions: { ...x.sessions, [actorId]: undefined }, members: x.members.map((m) => (m.actor === actorId ? { ...m, session: undefined } : m)) }));
                appendTrail(company.id, { actor: actorId, action: 'MEMBERSHIP', target: actorName, summary: t('profile.sesi-di-p0-dicabut-oleh-pemiliknya', { p0: session!.device }) });
                fakeSave('/login', t('profile.sesi-dicabut'));
              }}
            />
          </div>
          <div className="px-5 py-4">
            <h3 className="mb-2 text-sm font-medium">{t('profile.riwayat-masuk-terakhir')}</h3>
            <ul className="divide-y text-sm">
              {signIns.map((x, i) => (
                <li key={`${x.at}-${i}`} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2">
                  <span>{x.device}, {x.place}<span className="block text-xs text-muted-foreground">{x.outcome}</span></span>
                  <span className="num text-xs text-muted-foreground">{fmt.dateTime(x.at)}</span>
                </li>
              ))}
            </ul>
          </div>
        </Panel>
        <Panel title={t('profile.data-diri')}>
          <form className="grid gap-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); fakeSave(undefined, t('profile.profil-akan-disimpan')); }}>
            <Field label={t('profile.nama-lengkap')} htmlFor="name"><Input id="name" defaultValue={actorName} className="h-9 bg-card" /></Field>
            <Field label={t('profile.email')} htmlFor="email" hint={t('profile.email-dipakai-untuk-masuk-mengubahnya-meme')}><Input id="email" type="email" defaultValue={me.email} className="h-9 bg-card" /></Field>
            <div className="sm:col-span-2"><GuardedButton type="submit" allowed={{ ok: true }}>{t('profile.simpan-profil')}</GuardedButton></div>
          </form>
        </Panel>
        <Panel title={t('profile.keanggotaan')} flush>
          <ul className="divide-y text-sm">
            {companies.map((c, i) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <span className="font-medium">{c.name}</span>
                <span className="flex flex-wrap gap-1.5">{(i === 0 ? me.roles : ['manager' as const]).map((r) => <Pill key={r}>{roleLabel(t, r)}</Pill>)}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title={t('profile.ganti-kata-sandi')}>
          <form
            noValidate
            className="grid gap-5 sm:grid-cols-3"
            onSubmit={(e) => { e.preventDefault(); setTried(true); if (!pwProblem) fakeSave(undefined, t('profile.kata-sandi-akan-diganti')); }}
          >
            <Field label={t('profile.kata-sandi-lama')} htmlFor="current-password"><Input id="current-password" type="password" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} className="h-9 bg-card" /></Field>
            <Field label={t('profile.kata-sandi-baru')} htmlFor="new-password" hint={t('profile.minimal-12-karakter')}><Input id="new-password" type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} className="h-9 bg-card" /></Field>
            <Field label={t('profile.ulangi-kata-sandi-baru')} htmlFor="confirm-password"><Input id="confirm-password" type="password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} className="h-9 bg-card" /></Field>
            {tried && pwProblem && <p className="flex items-center gap-2 text-sm text-destructive sm:col-span-3"><AlertCircle className="size-4" aria-hidden />{pwProblem}</p>}
            <div className="sm:col-span-3"><GuardedButton type="submit" allowed={{ ok: true }}>{t('profile.ganti-kata-sandi')}</GuardedButton></div>
          </form>
        </Panel>
      </div>
    </>
  );
}

function LiveProfile() {
  const t = useTranslations();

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
        if (!cancel) setError(err instanceof ApiError ? err.message : t('errors.fallback'));
      });
    return () => {
      cancel = true;
    };
  }, []);
  const me = session?.identity;
  return (
    <>
      <PageHeader title={t('profile.profil-akun')} description={t('profile.sesi-ini-dan-riwayat-masuk-akun-anda')} />
      <Panel title={t('profile.bahasa')} description={t('profile.bahasa-berlaku-untuk-akun-anda-di-semua-perus')}>
        <LocaleSwitch className="text-sm" />
      </Panel>
      <div className="grid max-w-4xl gap-6">
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Panel title={t('profile.data-diri')}>
          <p className="text-sm font-medium">{me?.name}</p>
          <p className="text-sm text-muted-foreground">{me?.email}</p>
        </Panel>
        <Panel title={t('profile.sesi')} description={t('profile.akun-hanya-bisa-masuk-di-satu-perangkat-ma')}>
          <p className="mb-3 text-sm">{t('profile.perangkat-ini-sedang-masuk')}{session?.company ? ` di ${session.company.name}` : ''}.</p>
          <Button
            variant="outline"
            className="h-9"
            onClick={() => {
              void logout().then(() => refreshSession());
            }}
          >
            {t('profile.keluar')} </Button>
        </Panel>
        <Panel title={t('profile.riwayat-masuk-terakhir')} flush>
          <ul className="divide-y text-sm">
            {signIns.map((item) => (
              <li key={item.id} className="flex flex-wrap justify-between gap-2 px-5 py-3">
                <span>{item.user_agent || t('profile.perangkat')}, {item.approximate_place || 'unknown'}</span>
                <span className="num text-xs text-muted-foreground">{item.at}</span>
              </li>
            ))}
            {!signIns.length && <li className="px-5 py-6 text-sm text-muted-foreground">{t('profile.belum-ada-riwayat-masuk')}</li>}
          </ul>
        </Panel>
        <Panel title={t('profile.keanggotaan')} flush>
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
