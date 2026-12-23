'use client';

import Link from 'next/link';
import { Fragment, Suspense, useEffect, useState, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Choice } from '@/components/choice';
import { Loading, LoadGate, LoadMore } from '@/components/books-kit';
import { EmptyState, Field, LinkButton, Notice, PageHeader, Pill } from '@/components/kit';
import { books, type Account, type LedgerCursor, type LedgerLine, type LedgerPage, type Sides } from '@/lib/books';
import { useJakartaMonth } from '@/lib/current-month';
import { rupiah } from '@/lib/money';
import { useLoad, usePaged } from '@/lib/use-load';
import { useFormat } from '@/i18n/format-hook';
import { LedgerNav } from './nav';

type Range = { from: string; to: string };

/**
 * The view lives in the address, so a link or a reload shows the same one. A missing date is the current month and is
 * written into the address. `history.replaceState` changes the query without asking the server for the page again.
 */
function useAddress() {
  const params = useSearchParams();
  const pathname = usePathname();
  const month = useJakartaMonth();
  const [year, number] = month.split('-').map(Number);
  const from = params.get('from') || `${month}-01`;
  const to = params.get('to') || `${month}-${new Date(Date.UTC(year, number, 0)).getUTCDate()}`;
  const account = params.get('account') ?? '';
  const go = (next: Partial<Range & { account: string }>) => {
    const query = new URLSearchParams(params);
    for (const [key, value] of Object.entries({ from, to, ...next })) query.set(key, value);
    window.history.replaceState(null, '', `${pathname}?${query}`);
  };
  const missing = !params.get('from') || !params.get('to');
  useEffect(() => {
    if (missing) go({});
  }, [missing]);
  return { from, to, account, go };
}

/** The two dates, applied together: a half-typed year never asks the server for anything. */
function RangeForm({ from, to, onShow, children }: Range & { onShow: (range: Range) => void; children?: ReactNode }) {
  const t = useTranslations();
  return (
    <form
      className="mb-4 flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        onShow({ from: String(data.get('from')), to: String(data.get('to')) });
      }}
    >
      {children}
      <Field label={t('booksLedger.from')} htmlFor="from" className="w-full sm:w-44">
        <Input id="from" name="from" type="date" required defaultValue={from} key={from} className="num h-9 bg-card" />
      </Field>
      <Field label={t('booksLedger.to')} htmlFor="to" className="w-full sm:w-44">
        <Input id="to" name="to" type="date" required defaultValue={to} key={to} className="num h-9 bg-card" />
      </Field>
      <Button type="submit" variant="outline" className="h-9 px-3.5">{t('booksLedger.show')}</Button>
    </form>
  );
}

/** The other tab opens on the same dates, and on the same account when the address names one. */
function LiveNav() {
  const params = useSearchParams();
  const kept = new URLSearchParams();
  for (const key of ['account', 'from', 'to']) {
    const value = params.get(key);
    if (value) kept.set(key, value);
  }
  return <LedgerNav query={kept.size ? `?${kept}` : ''} />;
}

export function Header({ intro }: { intro: string }) {
  const t = useTranslations();
  return (
    <>
      <PageHeader title={t('ledger.generalLedger')} description={intro} />
      <Suspense fallback={<LedgerNav />}>
        <LiveNav />
      </Suspense>
    </>
  );
}

/** An opening total is not monthly activity, and a range that reaches back to it or before has nothing earlier. */
function Coverage({ cutOff, from }: { cutOff: string | null; from: string }) {
  const t = useTranslations();
  const fmt = useFormat();
  if (!cutOff || from > cutOff) return null;
  return <Notice tone="info" className="mb-4">{t('booksOpening.coverage', { date: fmt.date(cutOff) })}</Notice>;
}

/** "Load more" is pressed at the bottom of the list: bring the notice above it into view. Stable, so it runs once. */
const reveal = (element: HTMLElement | null) => element?.scrollIntoView({ block: 'nearest' });

function LedgerLines({ companyId, account, from, to }: Range & { companyId: string; account: Account }) {
  const t = useTranslations();
  const fmt = useFormat();
  const [reread, setReread] = useState(false);
  const load = usePaged<LedgerLine>(companyId, `${account.id} ${from} ${to}`, async (company, next) => {
    const cursor = next as LedgerCursor | null;
    const page = await books.ledger(company, { account: account.id, from, to }, cursor);
    // A back-dated post would change balances already on screen. Reloading drops this page and reads from the start.
    if (cursor && page.posted_seq !== cursor.posted_seq) {
      setReread(true);
      load.reload();
    }
    return { ...page, next: page.next && { ...page.next, posted_seq: cursor?.posted_seq ?? page.posted_seq } };
  });
  // Debit minus credit, flipped for the kinds that normally carry a credit, so a normal balance reads positive.
  const sign = account.kind === 'asset' || account.kind === 'expense' ? 1n : -1n;
  const balance = (amount: string) => rupiah(sign * BigInt(amount));

  return (
    <>
      {/* The live region is always there, so a screen reader hears the notice when it appears. */}
      <div role="status">
        {reread && (
          <div ref={reveal} className="mb-4 scroll-mt-20">
            <Notice tone="info">{t('booksLedger.rereadAfterPost')}</Notice>
          </div>
        )}
      </div>
      <LoadGate load={load}>
        {({ items, next, busy, moreError, first }) => {
          const { opening, closing, opening_cut_off } = first as LedgerPage;
          return (
            <>
              <Coverage cutOff={opening_cut_off} from={from} />
              <div className="rounded-lg border bg-card">
                <Table aria-label={`${account.code} ${account.name}`}>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">{t('ledger.date')}</TableHead>
                      <TableHead>{t('ledger.number')}</TableHead>
                      <TableHead>{t('ledger.memo')}</TableHead>
                      <TableHead className="text-right">{t('ledgerTrialBalance.debit')}</TableHead>
                      <TableHead className="text-right">{t('booksLedger.credit')}</TableHead>
                      <TableHead className="pr-5 text-right">{t('booksLedger.balance')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <TableRow className="font-medium">
                      <TableCell className="pl-5" colSpan={5}>
                      {t('booksLedger.openingBalance', { date: fmt.date(from) })}
                      {/* On a phone the balance column is off screen. A screen reader reads the column, not this copy. */}
                      <span aria-hidden className="num block sm:hidden">{balance(opening)}</span>
                    </TableCell>
                      <TableCell className="num pr-5 text-right">{balance(opening)}</TableCell>
                    </TableRow>
                    {items.map((line) => (
                      <TableRow key={`${line.entry_id} ${line.line_no}`}>
                        <TableCell className="num pl-5 text-muted-foreground">{fmt.date(line.entry_date)}</TableCell>
                        <TableCell className="num">
                          <Link href={`/journal/${line.entry_id}`} prefetch={false} className="text-primary hover:underline">{line.number}</Link>
                        </TableCell>
                        <TableCell className="min-w-56 whitespace-normal">
                          {line.memo || '—'}
                          {line.source_type === 'reversal' && <span className="ml-2 text-xs text-muted-foreground">{t('audit.reversal')}</span>}
                          {(line.line_memo || line.contact_name) && (
                            <span className="block text-xs text-muted-foreground">{[line.contact_name, line.line_memo].filter(Boolean).join(' · ')}</span>
                          )}
                        </TableCell>
                        <TableCell className="num text-right">{line.debit === '0' ? '' : rupiah(line.debit)}</TableCell>
                        <TableCell className="num text-right">{line.credit === '0' ? '' : rupiah(line.credit)}</TableCell>
                        <TableCell className="num pr-5 text-right">{balance(line.balance)}</TableCell>
                      </TableRow>
                    ))}
                    {items.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={6} className="px-5 py-8 text-center whitespace-normal text-muted-foreground">{t('booksLedger.noLines')}</TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell className="pl-5" colSpan={5}>
                      {t('booksLedger.closingBalance', { date: fmt.date(to) })}
                      <span aria-hidden className="num block sm:hidden">{balance(closing)}</span>
                    </TableCell>
                      <TableCell className="num pr-5 text-right font-semibold">{balance(closing)}</TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
              <LoadMore next={next} busy={busy} error={moreError} onMore={load.more} />
            </>
          );
        }}
      </LoadGate>
    </>
  );
}

function LedgerView({ companyId }: { companyId: string }) {
  const t = useTranslations();
  const { from, to, account, go } = useAddress();
  const accounts = useLoad(companyId, books.allAccounts);

  return (
    <LoadGate load={accounts}>
      {(chart) => {
        // A parent account holds no lines. An account of another company (after a switch) is not in the chart.
        const parents = new Set(chart.map((row) => row.parent_id));
        const options = chart.map((row) => {
          const label = `${row.code} ${row.name}`;
          return { value: row.id, label: row.status === 'archived' ? t('booksLedger.archivedAccount', { label }) : label, disabled: parents.has(row.id) };
        });
        const chosen = chart.find((row) => row.id === account);
        return (
          <>
            <RangeForm from={from} to={to} onShow={go}>
              <Field label={t('ledger.account')} htmlFor="account" className="w-full sm:w-72">
                {/* The select adds a hidden input after its button: one box keeps it out of the field's spacing. */}
                <div>
                  <Choice id="account" value={chosen ? account : null} onChange={(id) => go({ account: id })} options={options} placeholder={t('booksLedger.chooseAccount')} />
                </div>
              </Field>
            </RangeForm>
            {chosen ? (
              <LedgerLines key={`${chosen.id} ${from} ${to}`} companyId={companyId} account={chosen} from={from} to={to} />
            ) : (
              <div className="rounded-lg border bg-card">
                <EmptyState title={t('booksLedger.chooseAccount')}>{t('booksLedger.chooseAccountHint')}</EmptyState>
              </div>
            )}
          </>
        );
      }}
    </LoadGate>
  );
}

export function LiveLedger({ companyId }: { companyId: string }) {
  const t = useTranslations();
  return (
    <>
      <Header intro={t('booksLedger.ledgerIntro')} />
      <Suspense fallback={<Loading />}>
        <LedgerView companyId={companyId} />
      </Suspense>
    </>
  );
}

function Amounts({ sides, last }: { sides: Sides; last?: boolean }) {
  return (
    <>
      <TableCell className="num text-right">{sides.debit === '0' ? '' : rupiah(sides.debit)}</TableCell>
      <TableCell className={`num text-right ${last ? 'pr-5' : ''}`}>{sides.credit === '0' ? '' : rupiah(sides.credit)}</TableCell>
    </>
  );
}

function TrialBalanceTable({ companyId, from, to }: Range & { companyId: string }) {
  const t = useTranslations();
  const load = useLoad(companyId, (company) => books.trialBalance(company, from, to));
  const nothing = { debit: '0', credit: '0' };

  return (
    <LoadGate load={load}>
      {({ rows, prior_earnings, totals, opening_cut_off }) => (
        <>
        <Coverage cutOff={opening_cut_off} from={from} />
        <div className="rounded-lg border bg-card">
          {rows.length === 0 && !prior_earnings ? (
            <EmptyState
              title={t('booksLedger.emptyTrial')}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <LinkButton href="/ledger/opening-balances">{t('booksOpening.tab')}</LinkButton>
                  <LinkButton href="/journal" variant="outline">{t('booksLedger.openJournals')}</LinkButton>
                </div>
              }
            />
          ) : (
            <Table aria-label={t('ledger.tabTrialBalance')}>
              <TableHeader>
                <TableRow>
                  <TableHead rowSpan={2} className="pl-5">{t('ledger.account')}</TableHead>
                  <TableHead colSpan={2} scope="colgroup" className="text-center">{t('booksLedger.opening')}</TableHead>
                  <TableHead colSpan={2} scope="colgroup" className="text-center">{t('booksLedger.movement')}</TableHead>
                  <TableHead colSpan={2} scope="colgroup" className="pr-5 text-center">{t('booksLedger.closing')}</TableHead>
                </TableRow>
                <TableRow>
                  {['opening', 'movement', 'closing'].map((group) => (
                    <Fragment key={group}>
                      <TableHead className="text-right">{t('ledgerTrialBalance.debit')}</TableHead>
                      <TableHead className={`text-right ${group === 'closing' ? 'pr-5' : ''}`}>{t('booksLedger.credit')}</TableHead>
                    </Fragment>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.account_id}>
                    <TableCell className="min-w-44 pl-5 whitespace-normal">
                      <span className="num mr-2 text-muted-foreground">{row.code}</span>
                      <Link href={`/ledger?${new URLSearchParams({ account: row.account_id, from, to })}`} prefetch={false} className="text-primary hover:underline">{row.name}</Link>
                      {row.status === 'archived' && <Pill tone="muted" className="ml-2">{t('books.valueArchived')}</Pill>}
                    </TableCell>
                    <Amounts sides={row.opening} />
                    <Amounts sides={row.movement} />
                    <Amounts sides={row.closing} last />
                  </TableRow>
                ))}
                {prior_earnings && (
                  <TableRow>
                    <TableCell className="min-w-44 pl-5 whitespace-normal">
                      {t('booksLedger.priorEarnings')}
                      <span className="block text-xs text-muted-foreground">{t('booksLedger.priorEarningsNote')}</span>
                    </TableCell>
                    <Amounts sides={prior_earnings} />
                    <Amounts sides={nothing} />
                    <Amounts sides={prior_earnings} last />
                  </TableRow>
                )}
              </TableBody>
              <TableFooter>
                <TableRow className="font-semibold">
                  <TableCell className="pl-5">{t('booksJournal.total')}</TableCell>
                  <Amounts sides={totals.opening} />
                  <Amounts sides={totals.movement} />
                  <Amounts sides={totals.closing} last />
                </TableRow>
              </TableFooter>
            </Table>
          )}
        </div>
        </>
      )}
    </LoadGate>
  );
}

function TrialBalanceView({ companyId }: { companyId: string }) {
  const { from, to, go } = useAddress();
  return (
    <>
      <RangeForm from={from} to={to} onShow={go} />
      <TrialBalanceTable key={`${from} ${to}`} companyId={companyId} from={from} to={to} />
    </>
  );
}

export function LiveTrialBalance({ companyId }: { companyId: string }) {
  const t = useTranslations();
  return (
    <>
      <Header intro={t('booksLedger.trialIntro')} />
      <Suspense fallback={<Loading />}>
        <TrialBalanceView companyId={companyId} />
      </Suspense>
    </>
  );
}
