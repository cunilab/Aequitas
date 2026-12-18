'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, MonitorSmartphone, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ConfirmAction } from '@/components/confirm';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, Notice, PageHeader, Panel, Pill } from '@/components/kit';
import { companies } from '@/lib/demo-data';
import { roleLabel } from '@/i18n/labels';
import type { RoleId } from '@/lib/demo-data';
import { appendTrail, update, useStore } from '@/lib/demo-store';
import { api, ApiError } from '@/lib/api';
import { errorText } from '@/lib/use-load';
import { deviceParts } from '@/lib/device-label';
import { LocaleSwitch } from '@/components/locale-switch';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

function signInDevice(userAgent: string, onOs: (browser: string, os: string) => string, unknown: string) {
  const parts = deviceParts(userAgent);
  if (!parts) return unknown;
  if (parts.browser && parts.os) return onOs(parts.browser, parts.os);
  return parts.browser || parts.os;
}

const ROLES = ['owner', 'manager', 'preparer', 'reviewer', 'closer', 'auditor'] as const;

function signInPlace(place: string) {
  const trimmed = place.trim();
  if (!trimmed || trimmed === 'unknown') return '';
  return trimmed;
}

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
      title={t('profile.twoStepAuthentication')}
      description={t('profile.aCodeAuthenticatorAppEvery')}
      action={stage === 'on' ? <Pill tone="accent"><ShieldCheck className="size-3" aria-hidden /> {t('profile.on')}</Pill> : <Pill tone={required ? 'warning' : 'muted'}>{required ? t('profile.requiredNotSetUp') : t('profile.notSetUp')}</Pill>}
    >
      {stage === 'off' && (
        <div className="space-y-4">
          {required && <Notice>{t('profile.twoStepAuthenticationRequiredManagers')}{isOwner ? t('profile.andBusinessOwner') : ''}{t('profile.setupNowSuffix')}</Notice>}
          <Button className="h-9" onClick={() => setStage('setup')}>{t('profile.setUpTwoStepAuthentication')}</Button>
        </div>
      )}
      {stage === 'setup' && (
        <ol className="grid gap-6 text-sm md:grid-cols-[auto_minmax(0,1fr)]">
          <li className="space-y-2">
            <p className="font-medium">{t('profile.step1ScanAuthenticator')}</p>
            <div className="grid size-44 grid-cols-[repeat(21,1fr)] gap-0 rounded-md border bg-white p-2" role="img" aria-label={t('profile.qrCodeAuthenticatorAppSample')}>
              {QR.map((b, i) => <span key={i} className={b ? 'bg-foreground' : ''} />)}
            </div>
            <p className="text-xs text-muted-foreground">{t('profile.cannotScanTypeTheKey')} <span className="num font-medium text-foreground">{t('profile.totpSecretExample')}</span></p>
          </li>
          <li className="space-y-3">
            <p className="font-medium">{t('profile.step2Enter6DigitCode')}</p>
            <Field label={t('profile.authenticatorCode')} htmlFor="mfa-code">
              <Input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} aria-invalid={tried && code.length !== 6 ? true : undefined} className="num block h-9 w-40 bg-card tracking-[0.3em]" />
            </Field>
            {tried && code.length !== 6 && <p className="text-xs text-destructive">{t('profile.enter6DigitsAuthenticatorApp')}</p>}
            <p className="text-xs text-muted-foreground">{t('profile.afterYouReceive10One')}</p>
            <div className="flex gap-2">
              <Button className="h-9" onClick={() => { setTried(true); if (code.length === 6) { setStage('on'); fakeSave(undefined, t('profile.twoStepAuthenticationWillTurned')); } }}>{t('profile.turnOn')}</Button>
              <Button variant="ghost" className="h-9" onClick={() => setStage('off')}>{t('profile.cancel')}</Button>
            </div>
          </li>
        </ol>
      )}
      {stage === 'on' && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="text-muted-foreground">{t('profile.onAuthenticatorApp10Recovery')}</p>
          <Button variant="outline" className="h-9" onClick={() => fakeSave(undefined, t('profile.newRecoveryCodesWillCreated'))}>{t('profile.createNewRecoveryCodes')}</Button>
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
  const pwProblem = !pw.old ? t('profile.enterYourCurrentPassword') : pw.next.length < 12 ? t('profile.theNewPasswordMustLeast') : pw.next !== pw.again ? t('profile.thePasswordConfirmationDoesNot') : null;
  return (
    <>
      <PageHeader title={t('profile.accountProfile')} description={t('profile.yourAccountDetailsApplyEvery')} />
      <div className="grid max-w-4xl grid-cols-1 gap-6">
        <Panel title={t('profile.language')} description={t('profile.theDisplayLanguageYourAccount')}>
          <LocaleSwitch className="text-sm" />
        </Panel>
        <TwoStep />
        <Panel title={t('profile.session')} description={t('profile.anAccountCanSignedOnly')} flush>
          <div className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
            <div className="flex items-start gap-3">
              <MonitorSmartphone className="mt-0.5 size-5 text-muted-foreground" aria-hidden />
              <div className="text-sm">
                {session ? (
                  <>
                    <p className="flex items-center gap-2 font-medium">{session.device}, {session.place} <Pill tone="accent">{t('profile.thisDevice')}</Pill></p>
                    <p className="num text-xs text-muted-foreground">{t('profile.signedIn')} {fmt.dateTime(session.since)}</p>
                  </>
                ) : (
                  <p className="text-muted-foreground">{t('profile.thisAccountHasNoActive')}</p>
                )}
              </div>
            </div>
            <ConfirmAction
              variant="outline"
              allowed={!session ? { ok: false, reason: t('settingsUsers.thereIsNoActiveSession') } : opAllowed('revoke-session')}
              label={t('profile.revoke')}
              title={t('profile.confirmRevokeThisSession')}
              description={t('profile.youWillSignedOutDevice')}
              confirmLabel={t('settingsUsers.revokeSession')}
              onConfirm={() => {
                update((x) => ({ sessions: { ...x.sessions, [actorId]: undefined }, members: x.members.map((m) => (m.actor === actorId ? { ...m, session: undefined } : m)) }));
                appendTrail(company.id, { actor: actorId, action: 'MEMBERSHIP', target: actorName, summary: t('profile.theSessionDevicenameRevokedOwner', { deviceName: session!.device }) });
                fakeSave('/login', t('profile.sessionRevoked'));
              }}
            />
          </div>
          <div className="px-5 py-4">
            <h3 className="mb-2 text-sm font-medium">{t('profile.recentSignIns')}</h3>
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
        <Panel title={t('profile.yourDetails')}>
          <form className="grid gap-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); fakeSave(undefined, t('profile.theProfileWillBeSaved')); }}>
            <Field label={t('profile.fullName')} htmlFor="name"><Input id="name" defaultValue={actorName} className="h-9 bg-card" /></Field>
            <Field label={t('profile.email')} htmlFor="email" hint={t('profile.thisEmailUsedSignChanging')}><Input id="email" type="email" defaultValue={me.email} className="h-9 bg-card" /></Field>
            <div className="sm:col-span-2"><GuardedButton type="submit" allowed={{ ok: true }}>{t('profile.saveProfile')}</GuardedButton></div>
          </form>
        </Panel>
        <Panel title={t('profile.memberships')} flush>
          <ul className="divide-y text-sm">
            {companies.map((c, i) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <span className="font-medium">{c.name}</span>
                <span className="flex flex-wrap gap-1.5">{(i === 0 ? me.roles : ['manager' as const]).map((r) => <Pill key={r}>{roleLabel(t, r)}</Pill>)}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title={t('profile.changePassword')}>
          <form
            noValidate
            className="grid gap-5 sm:grid-cols-3"
            onSubmit={(e) => { e.preventDefault(); setTried(true); if (!pwProblem) fakeSave(undefined, t('profile.thePasswordWillBeChanged')); }}
          >
            <Field label={t('profile.currentPassword')} htmlFor="current-password"><Input id="current-password" type="password" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} className="h-9 bg-card" /></Field>
            <Field label={t('profile.newPassword')} htmlFor="new-password" hint={t('profile.atLeast12Characters')}><Input id="new-password" type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} className="h-9 bg-card" /></Field>
            <Field label={t('profile.repeatTheNewPassword')} htmlFor="confirm-password"><Input id="confirm-password" type="password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} className="h-9 bg-card" /></Field>
            {tried && pwProblem && <p className="flex items-center gap-2 text-sm text-destructive sm:col-span-3"><AlertCircle className="size-4" aria-hidden />{pwProblem}</p>}
            <div className="sm:col-span-3"><GuardedButton type="submit" allowed={{ ok: true }}>{t('profile.changePassword')}</GuardedButton></div>
          </form>
        </Panel>
      </div>
    </>
  );
}

function LiveProfile() {
  const t = useTranslations();
  const fmt = useFormat();

  const { session, logout, refreshSession } = useDemo();
  const [signIns, setSignIns] = useState<{ id: string; at: string; user_agent: string; approximate_place: string }[]>([]);
  const [signInsReady, setSignInsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancel = false;
    api<{ sign_ins: { id: string; at: string; user_agent: string; approximate_place: string }[] }>('/api/profile/sign-ins')
      .then((body) => {
        if (!cancel) setSignIns(body.sign_ins ?? []);
      })
      .catch((err: unknown) => {
        if (!cancel) setError(err instanceof ApiError ? err.message : t('errors.fallback'));
      })
      .finally(() => {
        if (!cancel) setSignInsReady(true);
      });
    return () => {
      cancel = true;
    };
  }, []);
  const me = session?.identity;
  const [name, setName] = useState(me?.name ?? '');
  const [saving, setSaving] = useState(false);
  return (
    <>
      <PageHeader title={t('profile.accountProfile')} description={t('profile.thisSessionYourSignHistory')} />
      <div className="grid max-w-4xl grid-cols-1 gap-6">
        <Panel title={t('profile.language')} description={t('profile.theDisplayLanguageYourAccount')}>
          <LocaleSwitch className="text-sm" />
        </Panel>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Panel title={t('profile.yourDetails')}>
          <form
            className="grid gap-5 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              setSaving(true);
              api('/api/profile/name', { method: 'POST', body: JSON.stringify({ name }) })
                .then(() => {
                  toast.success(t('profile.nameSaved'));
                  return refreshSession();
                })
                .catch((err: unknown) => toast.error(errorText(err)))
                .finally(() => setSaving(false));
            }}
          >
            <Field label={t('profile.fullName')} htmlFor="name"><Input id="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} autoComplete="name" className="h-9 bg-card" /></Field>
            <Field label={t('profile.email')} htmlFor="email"><Input id="email" type="email" value={me?.email ?? ''} readOnly className="h-9 bg-card" /></Field>
            <div className="sm:col-span-2"><GuardedButton type="submit" allowed={{ ok: !saving && name.trim() !== '' && name.trim() !== me?.name }}>{t('profile.saveProfile')}</GuardedButton></div>
          </form>
        </Panel>
        <Panel title={t('profile.session')} description={t('profile.anAccountCanSignedOnly')}>
          <p className="mb-3 text-sm">{session?.company ? t('profile.thisDeviceSignedInAt', { companyName: session.company.name }) : t('profile.thisDeviceIsSignedIn')}</p>
          <Button
            variant="outline"
            className="h-9"
            onClick={() => {
              void logout().then(() => refreshSession());
            }}
          >
            {t('profile.signOut')} </Button>
        </Panel>
        <Panel title={t('profile.recentSignIns')} flush>
          <ul className="divide-y text-sm">
            {signIns.map((item) => {
              const place = signInPlace(item.approximate_place);
              const device = signInDevice(
                item.user_agent,
                (browser, os) => t('profile.browserOnOs', { browser, os }),
                t('profile.unknownDevice'),
              );
              return (
                <li key={item.id} className="flex flex-wrap justify-between gap-2 px-5 py-3">
                  <span>{place ? `${device}, ${place}` : device}</span>
                  <span className="num text-xs text-muted-foreground">{fmt.signInAt(item.at)}</span>
                </li>
              );
            })}
            {signInsReady && !signIns.length && <li className="px-5 py-6 text-sm text-muted-foreground">{t('profile.noSignInsYet')}</li>}
          </ul>
        </Panel>
        <Panel title={t('profile.memberships')} flush>
          <ul className="divide-y text-sm">
            {(session?.companies ?? []).map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <span className="font-medium">{item.name}</span>
                <span className="flex flex-wrap gap-1.5">{item.roles.map((role) => <Pill key={role}>{(ROLES as readonly string[]).includes(role) ? roleLabel(t, role as RoleId) : role}</Pill>)}</span>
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
