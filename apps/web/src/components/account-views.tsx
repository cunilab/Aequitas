'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Archive, CalendarClock, Eye, FileDown, ShieldOff } from 'lucide-react';
import { Loading } from './books-kit';
import { ConfirmAction } from './confirm';
import { Button } from './ui/button';
import { useDemo } from './demo-context';
import { Denied, Notice, PageHeader, Panel, Pill } from './kit';
import type { Subscription } from '@/lib/demo-data';
import { subscriptionLabel, supportAreaLabel } from '@/i18n/labels';
import { operatorName, useGrant, useStore, type Grant, type GrantStatus } from '@/lib/demo-store';
import { demoOffline } from '@/lib/demo-flag';
import { date, dateTime } from '@/lib/format';
import { useSession } from './session-context';
import { cn } from '@/lib/utils';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

export const areaLabel = (t: (key: 'labels.areaJournal' | 'labels.areaSales' | 'labels.areaPurchases' | 'labels.areaBank' | 'labels.areaTax') => string, v: string) => supportAreaLabel(t, v);

/** "Journal" or "Journal: JE-2026-1201, JE-2026-1205" when narrowed to records. */
export const grantScope = (t: (key: 'labels.areaJournal' | 'labels.areaSales' | 'labels.areaPurchases' | 'labels.areaBank' | 'labels.areaTax') => string, g: Pick<Grant, 'area' | 'records'>) => (g.records.length ? `${areaLabel(t, g.area)}: ${g.records.join(', ')}` : areaLabel(t, g.area));

const ANNOUNCE = {
  active: 'labels.grantStarted',
  expired: 'labels.grantExpired',
  revoked: 'labels.grantRevoked',
} as const;

/** Announces grant start, expiry and revocation once; the ticking timer stays out of any live region. */
export function GrantAnnouncer({ status }: { status: GrantStatus }) {
  const t = useTranslations();
  const [prev, setPrev] = useState(status);
  const [msg, setMsg] = useState('');
  if (status !== prev) {
    setPrev(status);
    setMsg(status in ANNOUNCE ? t(ANNOUNCE[status as keyof typeof ANNOUNCE]) : '');
  }
  return <p role="status" className="sr-only">{msg}</p>;
}

const SUB_TONE = { active: 'accent', past_due: 'warning', suspended: 'danger', ended: 'muted' } as const;
export function SubscriptionPill({ state }: { state: Subscription }) {
  const t = useTranslations();
  return <Pill tone={SUB_TONE[state]}>{subscriptionLabel(t, state)}</Pill>;
}

export function SeatCount({ used, limit, className }: { used: number; limit: number; className?: string }) {
  const t = useTranslations();

  return (
    <div className={cn('min-w-48', className)}>
      <p className="text-sm">
        {t('accountViews.seats')} <span className="num font-medium">{used}</span> {t('accountViews.seatsOfPrefix')} <span className="num font-medium">{limit}</span> {t('accountViews.inUse')} </p>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={t('accountViews.usedLimitSeatsUse', { used, limit })}>
        <div className={cn('h-full rounded-full', used >= limit ? 'bg-warning' : 'bg-primary')} style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
      </div>
    </div>
  );
}

export function StatusBanners() {
  const t = useTranslations();
  const fmt = useFormat();

  const { subscription, company } = useDemo();
  const { grant, clock, until } = useGrant(company.id);
  const cancelAt = useStore().cancelAt[company.id];
  return (
    <div className="space-y-3 [&:has(>*:not(.sr-only))]:mb-6">
      <GrantAnnouncer status={grant.status} />
      {cancelAt && (
        <Notice icon={CalendarClock}>
          <span className="font-medium">{t('accountViews.scheduledSubscriptionCancellationEffective')} <span className="num">{fmt.date(cancelAt)}</span>.</span> {t('accountViews.untilDateWorkContinuesUsual')} </Notice>
      )}
      {subscription === 'past_due' && (
        <Notice icon={CalendarClock}>
          <span className="font-medium">{t('accountViews.theSubscriptionHasPastDue')}</span> {t('accountViews.workContinuesUsualDuringGrace')} <span className="num">{t('accountViews.graceEndDate')}</span>{t('accountViews.suspendedAfterGracePeriod')} </Notice>
      )}
      {subscription === 'suspended' && (
        <Notice tone="danger" icon={ShieldOff}>
          <span className="font-medium">{t('accountViews.theSubscriptionIsSuspended')}</span> {t('accountViews.theBooksReadOnlyWriting')} </Notice>
      )}
      {grant.status === 'active' && (
        <Notice tone="info" icon={Eye}>
          <span className="font-medium">{t('accountViews.supportAccessIsActive')}</span> {operatorName(grant.operator)} {t('accountViews.teamCanReadConnector')} {grantScope(t, grant)} {t('accountViews.untilConnector')} <span className="num">{until && fmt.dateTime(until)}</span> {t('accountViews.remainingPrefix')} <span className="num">{clock}</span>{t('accountViews.viewAuditSuffix')}{' '}
          <Link href={`/companies/${company.id}`} className="font-medium underline underline-offset-2">{t('accountViews.manageAccess')}</Link>
        </Notice>
      )}
    </div>
  );
}

/**
 * Suspended: only owner and Auditor enter, plus every role on the read-only chart, contacts and periods. Ended: owner-only export portal (plus the audit trail).
 * Open regardless: the company picker, the personal profile, and another company's switch prompt
 * (which shows only the picker's own data); the active company's detail follows its own state.
 */
/** The read-only books screens that stay open while suspended. Every role with BooksRead may read them. */
const SUSPENDED_READ_PAGES = ['/settings/accounts', '/contacts', '/period-close', '/journal'];

export function AccountGate({ children }: { children: ReactNode }) {
  const t = useTranslations();

  const { subscription, isOwner, role, company, live, session } = useDemo();
  const { state } = useSession();
  const pathname = usePathname();
  // The demo pages are the offline prototype. Until the session is known they would show sample data to a live user.
  if (!live && !(state.status === 'offline' && demoOffline)) return <Loading />;
  // No active company, for example after a revoke: nothing below this has data of its own to show.
  if (session && !session.company && pathname !== '/profile') return <ChooseCompany />;
  const otherCompany = pathname.startsWith('/companies/') && pathname !== `/companies/${company.id}`;
  if (pathname === '/companies' || pathname === '/profile' || otherCompany) return <>{children}</>;
  const booksRead = live && SUSPENDED_READ_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`));
  if (subscription === 'suspended' && !isOwner && role !== 'auditor' && !booksRead)
    return <Denied reason={t('accountViews.suspendedReason')}>{live ? t('accountViews.contactBusinessOwnerIfYou') : t('accountViews.chooseAnotherCompanyCompaniesPage')}</Denied>;
  if (subscription === 'ended') {
    if (!isOwner) return <Denied reason={t('accountViews.endedReason')}>{live ? t('accountViews.onlyBusinessOwnerCanOpen') : t('accountViews.switchDemoRoleAdminBusiness')}</Denied>;
    if (pathname !== '/audit') return <ExportPortal />;
  }
  return <>{children}</>;
}

function ChooseCompany() {
  const t = useTranslations();
  const { session, setCompanyId } = useDemo();
  const companies = session?.companies ?? [];
  return (
    <>
      <PageHeader title={t('accountViews.chooseCompanyTitle')} />
      <Panel className="max-w-xl">
        <p className="text-sm text-muted-foreground">{companies.length ? t('accountViews.chooseCompanyText') : t('accountViews.noCompanyText')}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {companies.map((item) => (
            <Button key={item.id} variant="outline" className="h-9" onClick={() => setCompanyId(item.id)}>
              {t('accountViews.openCompany', { companyName: item.name })}
            </Button>
          ))}
          {session?.identity.kind === 'operator' && (
            <Link href="/admin" className="self-center text-sm font-medium underline underline-offset-2">{t('appShell.openTheOperatorArea')}</Link>
          )}
        </div>
      </Panel>
    </>
  );
}

function ExportPortal() {
  const t = useTranslations();

  const { company, fakeSave } = useDemo();
  return (
    <>
      <PageHeader
        title={t('accountViews.exportPortal')}
        description={t('accountViews.theSubscriptionCompanynameHasEnded', { companyName: company.name })}
      />
      <div className="grid max-w-4xl gap-6 md:grid-cols-2">
        <Panel title={t('accountViews.fullExport')} description={t('accountViews.onePointTimeWholeCompanys')}>
          <ul className="mb-5 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>{t('accountViews.readableReportsAndCsv')}</li>
            <li>{t('accountViews.machineReadableVersionedRecordsReference')}</li>
            <li>{t('accountViews.auditReceiptsAndOriginalDocuments')}</li>
            <li>{t('accountViews.schemaDescriptionAndChecksumManifest')}</li>
          </ul>
          <ConfirmAction
            allowed={{ ok: true }}
            label={<><FileDown /> {t('accountViews.createFullExport')}</>}
            title={t('accountViews.confirmCreateFullExport')}
            description={t('accountViews.creatingDownloadingRecordedAuditTrail')}
            confirmLabel={t('companiesIdCompanyDetail.createExport')}
            stepUp
            onConfirm={() => fakeSave(undefined, t('accountViews.aFullExportWillCreated'))}
          />
        </Panel>
        <Panel title={t('accountViews.auditTrail')} description={t('accountViews.everyAuditRecordCompanyCan')}>
          <p className="mb-5 text-sm text-muted-foreground">{t('accountViews.includingAequitasTeamActionsAffect')}</p>
          <Link href="/audit" className="inline-flex h-9 items-center gap-2 rounded-md border px-3.5 text-sm font-medium hover:bg-muted">
            <Archive className="size-4" aria-hidden /> {t('accountViews.openTheAuditTrail')} </Link>
        </Panel>
      </div>
    </>
  );
}
