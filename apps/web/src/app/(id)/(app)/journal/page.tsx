'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Search, SearchX } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDemo } from '@/components/demo-context';
import { EmptyState, EntryStatus, LinkButton, NoDataYet, PageHeader } from '@/components/kit';
import { entries, entryTotal, partyById } from '@/lib/demo-data';
import { num } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';
import { LiveOrDemo } from '@/components/books-kit';
import { LiveJournalList } from './live';

function DemoJournal() {
  const t = useTranslations();
const FILTERS = [
  { id: 'all', label: t('audit.all') },
  { id: 'draft', label: t('docViews.draft') },
  { id: 'posted', label: t('docViews.posted') },
] as const;
const SOURCE: Record<string, string> = {
  manual: t('journalNew.generalJournal'),
  sales_tax_invoice: t('contactsIdContactDetail.salesInvoice'),
  purchase_bill: t('contactsIdContactDetail.purchaseBills'),
  payment: t('appShell.navPayments'),
  vat_settlement: t('journal.ppnSettlement'),
  reversal: t('audit.reversal'),
};
  const fmt = useFormat();

  const { can } = useDemo();
  const [status, setStatus] = useState<(typeof FILTERS)[number]['id']>('all');
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const rows = entries.filter(
    (e) =>
      (status === 'all' || e.status === status) &&
      (!query || [e.id, e.memo, partyById(e.partyId)?.name ?? ''].some((t) => t.toLowerCase().includes(query))),
  );

  return (
    <>
      <PageHeader
        title={t('journal.journal')}
        description={t('journal.allEntriesDecember2026Posted')}
        actions={can('draft').ok ? <LinkButton href="/journal/new">{t('journal.newJournal')}</LinkButton> : undefined}
      />
      <NoDataYet>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div role="group" aria-label={t('journal.filterByStatus')} className="inline-flex rounded-md border bg-card p-0.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={status === f.id}
                onClick={() => setStatus(f.id)}
                className={cn('rounded-[5px] px-3 py-1.5 text-sm text-muted-foreground', status === f.id && 'bg-secondary font-medium text-foreground')}
              >
                {f.label}
                <span className="num ml-1.5 text-xs text-muted-foreground">
                  {f.id === 'all' ? entries.length : entries.filter((e) => e.status === f.id).length}
                </span>
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <label htmlFor="search" className="sr-only">{t('journal.searchJournals')}</label>
            <Input id="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('journal.searchNumberMemoParty')} className="h-9 bg-card pl-8" />
          </div>
        </div>

        <div className="rounded-lg border bg-card">
          {rows.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title={t('journal.noJournalsMatch')}
              action={<Button variant="outline" onClick={() => { setQ(''); setStatus('all'); }}>{t('journal.clearFilters')}</Button>}
            >
              {t('journal.noEntriesContainPrefix')}{q}{t('journal.noMatchFilterSuffix')} </EmptyState>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28 pl-5">{t('journal.date')}</TableHead>
                  <TableHead className="w-44">{t('journal.number')}</TableHead>
                  <TableHead>{t('journal.memo')}</TableHead>
                  <TableHead className="hidden md:table-cell">{t('journal.source')}</TableHead>
                  <TableHead className="w-28">{t('journal.status')}</TableHead>
                  <TableHead className="pr-5 text-right">{t('journal.amountRp')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((e) => (
                  <TableRow key={e.id} className="relative">
                    <TableCell className="num pl-5 text-muted-foreground">{fmt.date(e.date)}</TableCell>
                    <TableCell className="num">
                      <Link prefetch={false} href={`/journal/${e.id}`} className="font-medium after:absolute after:inset-0 hover:underline">
                        {e.id}
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-[36ch] truncate">
                      {e.memo}
                      {e.partyId && <span className="block truncate text-xs text-muted-foreground">{partyById(e.partyId)?.name}</span>}
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">{SOURCE[e.source]}</TableCell>
                    <TableCell><EntryStatus status={e.status} /></TableCell>
                    <TableCell className="num pr-5 text-right font-medium">{num(entryTotal(e))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          {rows.length} {t('journal.of')} {entries.length} {t('journal.entriesTotalDebitsPostedEntries')} {num(entries.filter((e) => e.status === 'posted').reduce((a, e) => a + entryTotal(e), 0))}.
        </p>
      </NoDataYet>
    </>
  );
}

export default function JournalListPage() {
  return <LiveOrDemo demo={<DemoJournal />} live={(companyId) => <LiveJournalList companyId={companyId} />} />;
}
