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
import { api, ApiError } from '@/lib/api';
import { demoSwitcher } from '@/lib/demo-flag';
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
        <dt className="text-muted-foreground">{t('invitation.company')}</dt><dd>{company}</dd>
        <dt className="text-muted-foreground">{t('invitation.for')}</dt><dd className="break-all">{invite.name}, {invite.email}</dd>
        <dt className="text-muted-foreground">{t('invitation.role')}</dt><dd className="flex flex-wrap gap-1.5">{invite.roles.map((r) => <Pill key={r}>{roleLabel(t, r)}</Pill>)}</dd>
        <dt className="text-muted-foreground">{t('invitation.effectiveUntil')}</dt><dd className="num">{fmt.dateTime(invite.expiresAt)}</dd>
      </dl>
    </div>
  );
}

function ToLogin() {
  const t = useTranslations();
  return <Link href="/login" className="mt-6 inline-flex h-10 items-center rounded-md border px-4 text-sm font-medium hover:bg-muted">{t('invitation.backToSignIn')}</Link>;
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
      <Shell title={t('invitation.theActivationLinkNotValid')}>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('invitation.thisLinkUnknownIncompleteOpen')}</p>
        <ToLogin />
      </Shell>
    );

  const c = customers.find((x) => x.id === invite.company)!;
  const state = s.sub[invite.company];
  if (invite.status === 'used')
    return (
      <Shell title={t('invitation.theActivationLinkHasAlready')}>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('invitation.linkFor')} {invite.email} {t('invitation.inConnector')} {c.name} {t('invitation.hasUsedNoLongerValid')}</p>
        <ToLogin />
      </Shell>
    );
  if (invite.status === 'expired')
    return (
      <Shell title={t('invitation.theActivationLinkHasExpired')}>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('invitation.linkFor')} {invite.email} {t('invitation.effectiveUntilLower')} {fmt.date(invite.expiresAt)}{t('invitation.askBusinessOwnerSuffix')} {c.name} {t('invitation.askAequitasTeamNewLink')}</p>
        <ToLogin />
      </Shell>
    );
  if (state === 'suspended' || state === 'ended')
    return (
      <Shell title={t('invitation.theInvitationCannotAcceptedYet')}>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('invitation.subscription')} {c.name} {t('invitation.is')} {subscriptionLabel(t, state).toLowerCase()}{t('invitation.subscriptionInactiveSuffix')}</p>
        <Details invite={invite} company={c.name} />
        <ToLogin />
      </Shell>
    );
  if (!seatFree(s, invite.company))
    return (
      <Shell eyebrow={t('invitation.invitationToCompanyname', { companyName: c.name })} title={t('invitation.noSeatsLeft')}>
        <p className="mt-1.5 text-sm text-muted-foreground">
          {t('invitation.all')} {s.seats[invite.company]} {t('invitation.seats')} {c.name} {t('invitation.inUse')}{seatsUsed(s, invite.company)} {t('invitation.activeAccountsInvitationCannotAccepted')} {fmt.date(invite.expiresAt)}{t('invitation.retryAfterSeatFreedSuffix')} </p>
        <Details invite={invite} company={c.name} />
        <ToLogin />
      </Shell>
    );

  const eyebrow = t('invitation.activationLinkAequitasTeamRequest', { ownerName: c.owner.name });

  if (s.signedIn === invite.email)
    return (
      <Shell eyebrow={eyebrow} title={t('invitation.acceptInvitation')}>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('invitation.youAreSignedInAs')} <span className="font-medium text-foreground">{invite.email}</span>{t('invitation.acceptMembershipSuffix')} {c.name}{t('invitation.emailAloneNotEnoughSuffix')}</p>
        <Details invite={invite} company={c.name} />
        <div className="mt-6 flex flex-wrap gap-3">
          <Button
            className="h-10"
            onClick={() => {
              if (!seatFree(s, invite.company)) return;
              acceptInvite(invite.token);
              toast(t('periodClose.prototypeNothingIsSaved'), { description: t('invitation.invitationAcceptedYouMemberCompanyname', { companyName: c.name }) });
              router.push('/dashboard');
            }}
          >
            {t('invitation.acceptInvitation')} </Button>
          <Button variant="ghost" className="h-10" onClick={() => update(() => ({ signedIn: null }))}>{t('invitation.signOut')}</Button>
        </div>
      </Shell>
    );

  return (
    <Shell eyebrow={eyebrow} title={t('invitation.activateAccount')}>
      <p className="mt-1.5 text-sm text-muted-foreground">{t('invitation.youWereGivenAccessTo')} {c.name}{t('invitation.singleUseByPrefix')} {invite.email}{t('invitation.existingAccountHintSuffix')}</p>
      {s.signedIn && (
        <p role="alert" className="mt-4 rounded-md border border-warning/30 bg-warning-soft px-3 py-2.5 text-sm text-warning">
          {t('invitation.youAreSignedInAs')} {s.signedIn}{t('invitation.notConnector')} {invite.email}{t('invitation.recipientOnlySuffix')}{' '}
          <button type="button" className="font-medium underline underline-offset-2" onClick={() => update(() => ({ signedIn: null }))}>{t('invitation.signOut')}</button>
        </p>
      )}
      <Details invite={invite} company={c.name} />
      <form noValidate className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); setTried(true); if (!bad) update(() => ({ signedIn: invite.email })); }}>
        <Field label={t('invitation.createAPassword')} htmlFor="password" hint={!tried ? t('invitation.atLeast12Characters') : undefined}>
          <Input id="password" type="password" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={tried && bad ? true : undefined} aria-describedby={tried && bad ? 'password-error' : undefined} className="h-10" />
          {tried && bad && <p id="password-error" className="text-xs text-destructive">{t('invitation.passwordMin12Prefix')} {pw.length}.</p>}
        </Field>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" className="h-10">{t('invitation.activateAccount')}</Button>
          <Button type="button" variant="ghost" className="h-10" onClick={() => router.push(`/login?invite=${invite.token}`)}>{t('invitation.alreadyHaveAccountSign')}</Button>
        </div>
      </form>
    </Shell>
  );
}

function Checking() {
  const t = useTranslations();
  return (
    <Shell title={t('invitation.loadingTheInvitation')}>
      <p className="mt-2 text-sm text-muted-foreground">{t('invitation.checkingTheActivationLink')}</p>
    </Shell>
  );
}

function ApiAccept({ token }: { token: string }) {
  const t = useTranslations();

  const router = useRouter();
  const [answer, setPreview] = useState<{ company_name: string; email: string } | 'missing' | 'unavailable' | null>(null);
  const [tick, setTick] = useState(0);
  const [pw, setPw] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!token) return;
    let cancel = false;
    setPreview(null);
    api<{ company_name: string; email: string }>('/api/invitations/preview', {
      method: 'POST',
      body: JSON.stringify({ token }),
    })
      .then((row) => {
        if (!cancel) setPreview(row);
      })
      .catch((err: unknown) => {
        if (cancel) return;
        // Only the API's own refusal says the link is bad. No answer, a server failure or a rate limit does not.
        const refused = err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 429;
        setPreview(refused ? 'missing' : 'unavailable');
      });
    return () => {
      cancel = true;
    };
  }, [token, tick]);
  // A link without a token is never asked about.
  const preview = token ? answer : 'missing';
  if (preview === null) return <Checking />;
  if (preview === 'unavailable') {
    // The offline demo has no API: it shows its sample invitation. Everyone else is told to try again.
    if (demoSwitcher) return <Invitation />;
    return (
      <Shell title={t('invitation.unavailableTitle')}>
        <p role="alert" className="mt-1.5 text-sm text-muted-foreground">{t('invitation.unavailableBody')}</p>
        <Button className="mt-6 mr-3 h-10" onClick={() => setTick((value) => value + 1)}>{t('invitation.tryAgain')}</Button>
        <ToLogin />
      </Shell>
    );
  }
  if (preview === 'missing') {
    return (
      <Shell title={t('invitation.theActivationLinkNotValid')}>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('invitation.thisLinkUnknownHasReplaced')}</p>
        <ToLogin />
      </Shell>
    );
  }
  return (
    <Shell eyebrow={t('invitation.invitationToCompanyname', { companyName: preview.company_name })} title={t('invitation.activateAccount')}>
      <p className="mt-1.5 text-sm text-muted-foreground">{t('invitation.thisLinkIsFor')} {preview.email}{t('invitation.createPasswordToAcceptSuffix')}</p>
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
        <Field label={t('invitation.createAPassword')} htmlFor="password" hint={t('invitation.atLeast12Characters')}>
          <Input id="password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className="h-10" />
        </Field>
        <Button type="submit" className="h-10" disabled={pending}>{t('invitation.activateAccount')}</Button>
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
    <Suspense fallback={<Checking />}>
      <InviteRoute />
    </Suspense>
  );
}
