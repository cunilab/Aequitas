'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDemo } from '@/components/demo-context';
import { NoDataYet, PageHeader, Pill, Segmented } from '@/components/kit';
import { actorById, auditEvents, type AuditEvent } from '@/lib/demo-data';
import { roleLabel, uiText } from '@/i18n/labels';
import { useStore } from '@/lib/demo-store';
import { dateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const FILTERS = ['ALL', 'POSTING', 'DRAFT', 'SETTINGS', 'LOCK', 'ACCESS', 'MEMBERSHIP', 'SUBSCRIPTION', 'HISTORY', 'EXPORT'] as const;
export default function AuditPage() {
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
                      {e.target.startsWith('JE-') ? <Link href={`/journal/${e.target}`} className="num font-medium hover:underline">{e.target}</Link> : <span className="font-medium">{e.target}</span>}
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
