'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Search, SearchX } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Choice } from '@/components/choice';
import { EntrySheet } from '@/components/entry-views';
import { EmptyState, NoDataYet, PageHeader } from '@/components/kit';
import { ExportButtons } from '@/app/(id)/(app)/reports/report-frame';
import { accounts, ledgerLines, partyById, type JournalEntry } from '@/lib/demo-data';
import { num } from '@/lib/format';
import { LedgerNav } from './nav';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';
import { LiveOrDemo } from '@/components/books-kit';
import { LiveLedger } from './live';

const all = ledgerLines();
const used = accounts.filter((a) => all.some((r) => r.account.code === a.code));
function Ledger() {
  const t = useTranslations();
const accountOptions = [{ value: 'all', label: t('ledger.allAccounts') }, ...used.map((a) => ({ value: a.code, label: `${a.code} ${a.name}` }))];
  const fmt = useFormat();

  const params = useSearchParams();
  const [account, setAccount] = useState(params.get('account') ?? 'all');
  const [q, setQ] = useState('');
  const [inspect, setInspect] = useState<JournalEntry | null>(null);
  const query = q.trim().toLowerCase();
  const rows = all.filter(
    (r) =>
      (account === 'all' || r.account.code === account) &&
      (!query || [r.entry.id, r.entry.memo, partyById(r.line.partyId ?? r.entry.partyId)?.name ?? ''].some((t) => t.toLowerCase().includes(query))),
  );
  const single = account !== 'all' ? accounts.find((a) => a.code === account) : undefined;
  const debitNormal = single && (single.kind === 'asset' || single.kind === 'expense');
  let running = 0;
  const totalD = rows.reduce((s, r) => s + r.line.debit, 0);
  const totalC = rows.reduce((s, r) => s + r.line.credit, 0);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Choice aria-label={t('ledger.account')} value={account} onChange={setAccount} options={accountOptions} className="w-full sm:w-64" />
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <label htmlFor="search-ledger" className="sr-only">{t('ledger.searchPartyNumberOrMemo')}</label>
          <Input id="search-ledger" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('ledger.searchPartyNumberMemo')} className="h-9 bg-card pl-8" />
        </div>
      </div>
      <div className="rounded-lg border bg-card">
        {rows.length === 0 ? (
          <EmptyState icon={SearchX} title={t('ledger.noLinesMatch')} action={<Button variant="outline" onClick={() => { setQ(''); setAccount('all'); }}>{t('ledger.clearFilters')}</Button>}>
            {t('ledger.onlyLinesPostedEntriesAppear')} </EmptyState>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-28 pl-5">{t('ledger.date')}</TableHead>
                <TableHead className="w-36">{t('ledger.number')}</TableHead>
                {!single && <TableHead>{t('ledger.account')}</TableHead>}
                <TableHead>{t('ledger.memo')}</TableHead>
                <TableHead className="text-right">{t('ledger.debitRp')}</TableHead>
                <TableHead className={single ? 'text-right' : 'pr-5 text-right'}>{t('ledger.creditRp')}</TableHead>
                {single && <TableHead className="pr-5 text-right">{t('ledger.balanceRp')}</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                running += debitNormal ? r.line.debit - r.line.credit : r.line.credit - r.line.debit;
                const party = partyById(r.line.partyId ?? r.entry.partyId);
                return (
                  <TableRow key={r.key} className="cursor-pointer" onClick={() => setInspect(r.entry)}>
                    <TableCell className="num pl-5 text-muted-foreground">{fmt.date(r.entry.date)}</TableCell>
                    <TableCell className="num">
                      <button type="button" className="font-medium hover:underline" onClick={(e) => { e.stopPropagation(); setInspect(r.entry); }} aria-label={`Periksa ${r.entry.id}`}>
                        {r.entry.id}
                      </button>
                    </TableCell>
                    {!single && (
                      <TableCell className="whitespace-nowrap">
                        <span className="num mr-2 text-muted-foreground">{r.account.code}</span>
                        {r.account.name}
                      </TableCell>
                    )}
                    <TableCell className="max-w-[30ch] truncate">
                      {r.entry.memo}
                      {party && <span className="block truncate text-xs text-muted-foreground">{party.name}</span>}
                    </TableCell>
                    <TableCell className="num text-right">{r.line.debit ? num(r.line.debit) : ''}</TableCell>
                    <TableCell className={`num text-right ${single ? '' : 'pr-5'}`}>{r.line.credit ? num(r.line.credit) : ''}</TableCell>
                    {single && <TableCell className="num pr-5 text-right font-medium">{num(running)}</TableCell>}
                  </TableRow>
                );
              })}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell className="pl-5 font-medium" colSpan={single ? 3 : 4}>{t('ledger.amount')} {rows.length} {t('ledger.lines')}</TableCell>
                <TableCell className="num text-right font-semibold">{num(totalD)}</TableCell>
                <TableCell className={`num text-right font-semibold ${single ? '' : 'pr-5'}`}>{num(totalC)}</TableCell>
                {single && <TableCell className="num pr-5 text-right font-semibold">{num(running)}</TableCell>}
              </TableRow>
            </TableFooter>
          </Table>
        )}
      </div>
      <EntrySheet entry={inspect} onClose={() => setInspect(null)} />
    </>
  );
}

function DemoLedger() {
  const t = useTranslations();

  return (
    <>
      <PageHeader title={t('ledger.generalLedger')} actions={<ExportButtons what={t('ledger.exportName')} />} description={t('ledger.linesPostedEntriesDateOrder')} />
      <LedgerNav />
      <NoDataYet>
        <Suspense>
          <Ledger />
        </Suspense>
      </NoDataYet>
    </>
  );
}

export default function LedgerPage() {
  return <LiveOrDemo demo={<DemoLedger />} live={(companyId) => <LiveLedger companyId={companyId} />} />;
}
