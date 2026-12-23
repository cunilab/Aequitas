'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LiveOrDemo, LoadGate, LoadMore } from '@/components/books-kit';
import { books } from '@/lib/books';
import { usePaged } from '@/lib/use-load';
import { useDemo } from '@/components/demo-context';
import { NoDataYet, PageHeader, Pill, Segmented } from '@/components/kit';
import { actorById, auditEvents, type AuditEvent } from '@/lib/demo-data';
import { roleLabel, uiText } from '@/i18n/labels';
import { useStore } from '@/lib/demo-store';
import { cn } from '@/lib/utils';
import { useFormat } from '@/i18n/format-hook';
import { useLocale, useTranslations } from 'next-intl';

const FILTERS = ['ALL', 'POSTING', 'DRAFT', 'SETTINGS', 'LOCK', 'ACCESS', 'MEMBERSHIP', 'SUBSCRIPTION', 'HISTORY', 'EXPORT'] as const;
export default function AuditPage() {
  return <LiveOrDemo demo={<DemoAudit />} live={(companyId) => <LiveAudit companyId={companyId} />} />;
}

function LiveAudit({ companyId }: { companyId: string }) {
  const t = useTranslations();
  const fmt = useFormat();
  const locale = useLocale();
  const labels = new Map([
    ['account_create', t('audit.account_create')],
    ['account_update', t('audit.account_update')],
    ['account_archive', t('audit.account_archive')],
    ['account_reactivate', t('audit.account_reactivate')],
    ['contact_create', t('audit.contact_create')],
    ['contact_update', t('audit.contact_update')],
    ['contact_archive', t('audit.contact_archive')],
    ['contact_reactivate', t('audit.contact_reactivate')],
    ['period_create', t('audit.period_create')],
    ['period_lock', t('audit.period_lock')],
    ['period_reopen', t('audit.period_reopen')],
    ['journal_create', t('audit.journal_create')],
    ['journal_save', t('audit.journal_save')],
    ['journal_discard', t('audit.journal_discard')],
    ['journal_reverse', t('audit.journal_reverse')],
    ['journal_post', t('audit.journal_post')],
    ['ledger_solo_on', t('audit.ledger_solo_on')],
    ['ledger_solo_off', t('audit.ledger_solo_off')],
    ['emkm_record', t('audit.emkm_record')],
    ['emkm_withdraw', t('audit.emkm_withdraw')],
    ['statement_notes_save', t('audit.statement_notes_save')],
    ['membership_roles', t('audit.membership_roles')],
    ['membership_deactivate', t('audit.membership_deactivate')],
    ['membership_reactivate', t('audit.membership_reactivate')],
    ['session_revoke', t('audit.session_revoke')],
    ['invitation_accept', t('audit.invitation_accept')],
    ['login_request_fulfill', t('audit.login_request_fulfill')],
    ['login_request_decline', t('audit.login_request_decline')],
    ['ownership_transfer_start', t('audit.ownership_transfer_start')],
    ['ownership_transfer_accept', t('audit.ownership_transfer_accept')],
    ['setup_link', t('audit.setup_link')],
    ['owner_invitation', t('audit.owner_invitation')],
    ['ownership_transfer_cancel', t('audit.ownership_transfer_cancel')],
  ]);
  const load = usePaged(companyId, locale === 'en' ? 'en' : 'id', books.audit);
  return (
    <>
      <PageHeader title={t('audit.auditTrail')} description={t('audit.liveDescription')} />
      <LoadGate load={load}>
        {({ items, next, busy, moreError }) => (
          <>
            <div className="rounded-lg border bg-card">
              {items.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-muted-foreground">{t('audit.liveEmpty')}</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">{t('audit.time')}</TableHead>
                      <TableHead>{t('audit.actor')}</TableHead>
                      <TableHead>{t('audit.action')}</TableHead>
                      <TableHead>{t('audit.target')}</TableHead>
                      <TableHead className="pr-5">{t('audit.reason')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((event) => (
                      <TableRow key={event.id} className="align-top">
                        <TableCell className="num whitespace-nowrap pl-5">{fmt.signInAt(event.at)}</TableCell>
                        <TableCell>{event.actor_kind === 'operator' ? t('audit.aequitasTeam') : event.actor_name ?? (event.actor_kind === 'system' ? t('audit.system') : t('audit.unknownActor'))}</TableCell>
                        <TableCell>{labels.get(event.action) ?? t('audit.actionUnknown', { action: event.action })}</TableCell>
                        <TableCell className="break-all" title={event.target}>{event.target_label}</TableCell>
                        <TableCell className="whitespace-normal pr-5">{event.reason ?? '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
            <LoadMore next={next} busy={busy} error={moreError} onMore={load.more} />
          </>
        )}
      </LoadGate>
    </>
  );
}

function DemoAudit() {
  const t = useTranslations();
const actorName = (e: AuditEvent) => (e.actor === 'operator' ? t('audit.aequitasTeam') : e.actor === 'system' ? t('audit.system') : actorById(e.actor).name);
const ACTION_LABEL: Record<AuditEvent['action'], string> = {
  POSTING: t('dashboard.post'),
  REVERSAL: t('audit.reversal'),
  LOCK: t('audit.lockPeriod'),
  UNLOCK: t('audit.reopenPeriod'),
  SETTINGS: t('appShell.navSettings'),
  DRAFT: t('audit.draftCreated'),
  ACCESS: t('companiesIdCompanyDetail.supportAccess'),
  MEMBERSHIP: t('profile.memberships'),
  SUBSCRIPTION: t('companies.subscription'),
  HISTORY: t('history.history'),
  EXPORT: t('audit.export'),
};
  const fmt = useFormat();

  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL');
  const [source, setSource] = useState<'all' | 'company' | 'platform' | 'receipt'>('all');
  const { company } = useDemo();
  const trail = useStore().trail[company.id] ?? [];
  const rows = [...auditEvents, ...trail]
    .reverse()
    .filter((e) => filter === 'ALL' || e.action === filter || (filter === 'LOCK' && e.action === 'UNLOCK'))
    .filter((e) => source === 'all' || (source === 'company' ? !e.platform : source === 'platform' ? e.platform : e.receipt));
  return (
    <>
      <PageHeader title={t('audit.auditTrail')} description={t('audit.anAppendOnlyRecordIncluding')} />
      <NoDataYet>
        <div className="mb-3">
          <Segmented
            label={t('audit.filterBySource')}
            value={source}
            onChange={setSource}
            options={[
              { id: 'all', label: t('audit.allSources') },
              { id: 'company', label: t('audit.companyMembers') },
              { id: 'platform', label: t('audit.fromThePlatform') },
              { id: 'receipt', label: t('audit.viewReceipt') },
            ]}
          />
        </div>
        <div role="group" aria-label={t('audit.filterByAction')} className="mb-4 inline-flex flex-wrap rounded-md border bg-card p-0.5">
          {FILTERS.map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn('rounded-[5px] px-3 py-1.5 text-sm text-muted-foreground', filter === f && 'bg-secondary font-medium text-foreground')}>
              {f === 'ALL' ? t('audit.all') : f === 'LOCK' ? t('audit.lockAndReopen') : ACTION_LABEL[f]}
            </button>
          ))}
        </div>
        <div className="rounded-lg border bg-card">
          {rows.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted-foreground">{filter === 'LOCK' ? t('audit.noPeriodHasLockedReopened') : t('audit.thereNoRecordsFilter')}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14 pl-5 text-right">{t('audit.rowNumber')}</TableHead>
                  <TableHead>{t('audit.time')}</TableHead>
                  <TableHead>{t('audit.actor')}</TableHead>
                  <TableHead>{t('audit.action')}</TableHead>
                  <TableHead className="pr-5">{t('audit.summary')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((e) => (
                  <TableRow key={e.seq} className="align-top">
                    <TableCell className="num pl-5 text-right text-muted-foreground">{e.seq}</TableCell>
                    <TableCell className="num whitespace-nowrap text-muted-foreground">{fmt.dateTime(e.at)}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {actorName(e)}
                      <span className="block text-xs text-muted-foreground">{e.role ? roleLabel(t, e.role) : t('audit.platform')}</span>
                    </TableCell>
                    <TableCell>
                      <Pill tone={e.action === 'POSTING' ? 'accent' : e.action === 'DRAFT' ? 'neutral' : 'muted'}>{ACTION_LABEL[e.action]}</Pill>
                      {e.selfPosted && <Pill tone="warning" className="ml-1.5">{t('audit.selfApproved')}</Pill>}
                      {e.receipt && <Pill tone="warning" className="mt-1.5 block w-fit">{t('audit.viewReceipt')}</Pill>}
                      {e.platform && !e.receipt && <Pill tone="muted" className="mt-1.5 block w-fit">{t('audit.fromThePlatform')}</Pill>}
                    </TableCell>
                    <TableCell className="pr-5 whitespace-normal">
                      {e.target.startsWith('JE-') ? <Link prefetch={false} href={`/journal/${e.target}`} className="num font-medium hover:underline">{e.target}</Link> : <span className="font-medium">{e.target}</span>}
                      <span className="block text-muted-foreground">{uiText(t, e.summary)}</span>
                      {e.reason && <span className="block text-xs text-muted-foreground">{t('audit.reason')} {uiText(t, e.reason)}</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </NoDataYet>
    </>
  );
}
