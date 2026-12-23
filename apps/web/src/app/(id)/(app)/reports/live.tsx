'use client';

import Link from 'next/link';
import { Fragment, Suspense, useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LiveOrDemo, Loading, LoadGate, VALUE } from '@/components/books-kit';
import { useDemo } from '@/components/demo-context';
import { EmptyState, Field, LinkButton, Notice, PageHeader, SubNav } from '@/components/kit';
import { ApiError } from '@/lib/api';
import { books, type Amounts, type StatementGroup, type Statements } from '@/lib/books';
import { useJakartaMonth } from '@/lib/current-month';
import { rupiah } from '@/lib/money';
import { fiscalStart, isMonth, quickRanges } from '@/lib/months';
import { useLoad } from '@/lib/use-load';
import { useFormat } from '@/i18n/format-hook';
import { cn } from '@/lib/utils';

type View = 'position' | 'income';
export type Range = { from: string; to: string };
type Column = Statements['columns'][number];

const REASON = {
  before_framework: 'booksStatements.reasonBeforeFramework',
  before_cut_off: 'booksStatements.reasonBeforeCutOff',
  opening_total_only: 'booksStatements.reasonOpeningTotalOnly',
  no_entries: 'booksStatements.reasonNoEntries',
} as const;

/** The tabs, carrying the chosen months to the other statement. */
export function Nav({ query = '' }: { query?: string }) {
  const t = useTranslations();
  return (
    <SubNav items={[
      { href: `/reports/financial-position${query}`, label: t('reportsReportFrame.financialPosition') },
      { href: `/reports/income-statement${query}`, label: t('reportsReportFrame.incomeStatement') },
      { href: `/reports/notes${query}`, label: t('reportsReportFrame.notesCalk') },
      { href: `/reports/open-documents${query}`, label: t('reportsReportFrame.openDocuments') },
    ]} />
  );
}

function KeptNav() {
  const params = useSearchParams();
  const kept = new URLSearchParams();
  for (const key of ['from', 'to']) {
    const value = params.get(key);
    if (value) kept.set(key, value);
  }
  return <Nav query={kept.size ? `?${kept}` : ''} />;
}

/** A report that is not built yet: a signed-in company never sees the sample one. */
export function NotBuilt({ title }: { title: string }) {
  const t = useTranslations();
  return (
    <>
      <PageHeader title={t('booksStatements.reports')} />
      <Suspense fallback={<Nav />}>
        <KeptNav />
      </Suspense>
      <div className="rounded-lg border bg-card">
        <EmptyState title={t('booksStatements.notBuiltTitle', { report: title })}>{t('booksStatements.notBuiltBody')}</EmptyState>
      </div>
    </>
  );
}

/** The months live in the address, so a reload, Back and the other tab show the same ones. */
export function useMonths() {
  const params = useSearchParams();
  const pathname = usePathname();
  const month = useJakartaMonth();
  const given = (key: string) => {
    const value = params.get(key) ?? '';
    return isMonth(value) ? value : null;
  };
  const from = given('from') ?? month;
  const to = given('to') ?? month;
  const go = (range: Range) => window.history.replaceState(null, '', `${pathname}?${new URLSearchParams(range)}`);
  const missing = !given('from') || !given('to');
  useEffect(() => {
    if (missing) go({ from, to });
  }, [missing]);
  return { from, to, month, go };
}

export function PeriodForm({ from, to, month, startMonth, onShow }: Range & { month: string; startMonth: number | null; onShow: (range: Range) => void }) {
  const t = useTranslations();
  // The fiscal year is known from an answer. Until then only "this month" can be worked out.
  const quick = quickRanges(month, startMonth ?? 1);
  const form = useRef<HTMLFormElement>(null);
  // Empty or half-filled month fields, in the app's words: the browser's own tooltip uses its language.
  const [missing, setMissing] = useState<string[]>([]);
  const choose = (range: Range) => {
    setMissing([]);
    form.current?.reset();
    onShow(range);
  };
  return (
    <div className="mb-4 space-y-3">
      <form
        ref={form}
        noValidate
        className="flex flex-wrap items-start gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const range = { from: String(data.get('from')), to: String(data.get('to')) };
          const bad = (['from', 'to'] as const).filter((name) => !isMonth(range[name]));
          setMissing(bad);
          // The report on screen stays until both months are there.
          if (bad.length) (event.currentTarget.elements.namedItem(bad[0]) as HTMLInputElement).focus();
          else onShow(range);
        }}
      >
        {(['from', 'to'] as const).map((name) => {
          const value = name === 'from' ? from : to;
          const bad = missing.includes(name);
          return (
            <Field key={name} label={t(name === 'from' ? 'booksStatements.fromMonth' : 'booksStatements.toMonth')} htmlFor={name} className="w-full sm:w-48">
              {/* A browser without a month picker shows a text field. */}
              <Input id={name} name={name} type="month" required placeholder="YYYY-MM" defaultValue={value} key={value} aria-invalid={bad || undefined} aria-describedby={bad ? `${name}-error` : undefined} className="num h-9 bg-card" />
              {bad && <p id={`${name}-error`} className="text-xs text-destructive">{t('booksStatements.monthMissing')}</p>}
            </Field>
          );
        })}
        {/* Level with the fields, under their labels. */}
        <Button type="submit" variant="outline" className="h-9 px-3.5 sm:mt-6.5">{t('booksLedger.show')}</Button>
      </form>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('booksStatements.quickChoices')}>
        <Button variant="ghost" className="h-9 px-3" onClick={() => choose(quick.thisMonth)}>{t('booksStatements.thisMonth')}</Button>
        <Button variant="ghost" className="h-9 px-3" disabled={startMonth === null} onClick={() => choose(quick.yearToDate)}>{t('booksStatements.yearToDate')}</Button>
        <Button variant="ghost" className="h-9 px-3" disabled={startMonth === null} onClick={() => choose(quick.lastYear)}>{t('booksStatements.lastYear')}</Button>
      </div>
    </div>
  );
}

type Answer =
  | { kind: 'statements'; data: Statements }
  | { kind: 'not_recorded' }
  | { kind: 'not_effective'; since: string }
  | { kind: 'untied' };

/** The refusals the screen has something of its own to say about. Any other failure is the usual "failed, retry". */
async function read(company: string, range: Range): Promise<Answer> {
  try {
    return { kind: 'statements', data: await books.statements(company, range.from, range.to) };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.code === 'framework_not_recorded') return { kind: 'not_recorded' };
    if (error.code === 'framework_not_effective') return { kind: 'not_effective', since: (await books.settings(company)).emkm_from ?? '' };
    // The API answers this when the figures do not tie, and shows none of them.
    if (error.code === 'server_error') return { kind: 'untied' };
    throw error;
  }
}

function useLabels(view: View) {
  const fmt = useFormat();
  const months = (column: Column) => {
    const [from, to] = [column.from.slice(0, 7), column.to.slice(0, 7)];
    return from === to ? fmt.period(from) : `${fmt.period(from)} – ${fmt.period(to)}`;
  };
  // A position is at the last day of its column, income is over its months.
  return { months, column: (column: Column) => (view === 'position' ? fmt.date(column.to) : months(column)) };
}

function StatementTable({ data, view, title }: { data: Statements; view: View; title: string }) {
  const t = useTranslations();
  const fmt = useFormat();
  const labels = useLabels(view);
  const [chosen, before] = data.columns;
  const startMonth = Number(data.fiscal_year_start.slice(5, 7));
  // The ledger shows one fiscal year: a comparative that crosses one has no single ledger to open.
  const openable = [true, before.from.slice(0, 7) >= fiscalStart(before.to.slice(0, 7), startMonth)];
  const ledger = (account: string, column: Column) => `/ledger?${new URLSearchParams({ account, from: column.from, to: column.to })}`;
  const figure = (amount: string | null) => (amount === null ? t('booksStatements.notAvailable') : rupiah(amount));

  const row = (key: string, label: string, amounts: Amounts, style: { account?: string; strong?: boolean; total?: boolean } = {}) => (
    <TableRow key={key} className={cn(style.total && 'border-t-2 border-foreground/70 bg-muted/50', (style.strong || style.total) && 'font-semibold')}>
      <TableHead scope="row" className={cn('h-auto py-2 pl-5 [font-weight:inherit] whitespace-normal', style.account && 'pl-8')}>
        {style.account ? <Link href={ledger(style.account, chosen)} prefetch={false} className="text-primary hover:underline">{label}</Link> : label}
      </TableHead>
      <TableCell className="num pr-2 text-right align-top max-sm:pr-5">
        {figure(amounts[0])}
        {/* On a phone the comparative sits under the figure. A screen reader reads the column, not this copy. */}
        <span aria-hidden className="block text-xs font-normal text-muted-foreground sm:hidden">{figure(amounts[1])}</span>
      </TableCell>
      <TableCell className="num pr-5 text-right align-top text-muted-foreground max-sm:sr-only">
        {style.account && openable[1] && amounts[1] !== null ? (
          <>
            <Link href={ledger(style.account, before)} prefetch={false} className="hover:underline max-sm:hidden">{figure(amounts[1])}</Link>
            <span className="sm:hidden">{figure(amounts[1])}</span>
          </>
        ) : figure(amounts[1])}
      </TableCell>
    </TableRow>
  );

  const heading = (key: string, label: string, small?: boolean) => (
    <TableRow key={key} className="hover:bg-transparent">
      <TableHead scope="rowgroup" colSpan={3} className={cn('h-auto pl-5 whitespace-normal', small ? 'py-1.5 text-xs font-medium text-muted-foreground' : 'pt-5 pb-1.5 text-[13px] font-semibold')}>
        {label}
      </TableHead>
    </TableRow>
  );

  const accountRows = (group: StatementGroup) =>
    group.accounts.map((account) => row(
      account.account_id,
      `${account.code} ${account.name}${account.status === 'archived' ? ` (${t('books.valueArchived')})` : ''}`,
      account.amounts,
      { account: account.account_id },
    ));
  // A line's name reads as part of the sentence in its total. None of them starts with a proper noun.
  const lineTotal = (line: string) => t('booksStatements.lineTotal', { line: line.charAt(0).toLowerCase() + line.slice(1) });
  // A line with two or more rows has its own total.
  const groups = (lines: StatementGroup[]) =>
    lines.map((group) => (
      <Fragment key={group.line}>
        {heading(group.line, t(VALUE[group.line]), true)}
        {accountRows(group)}
        {group.accounts.length > 1 && row(`${group.line} total`, lineTotal(t(VALUE[group.line])), group.amounts, { strong: true })}
      </Fragment>
    ));
  const of = (lines: StatementGroup[], prefix: (line: string) => boolean) => lines.filter((group) => prefix(group.line));

  // Without a tax account with a figure, the income statement stops before tax. A wholly missing one keeps every row.
  const noTaxFigure = view === 'income' && data.income.lines.every((group) => group.line !== 'income_tax') && data.columns.some((column) => column.income === 'ok');

  const position = () => {
    const { position: p } = data;
    const assets = ['cash', 'receivable', 'inventory', 'fixed_asset', 'other_asset'];
    const liabilities = ['payable', 'bank_loan', 'other_liability'];
    const retained = p.lines.find((group) => group.line === 'retained_earnings');
    const computed = p.prior_earnings.some((amount) => amount !== null && amount !== '0');
    const retainedRows = (retained?.accounts.length ?? 0) + (computed ? 1 : 0);
    return (
      <>
        <TableBody>
          {heading('assets', t('booksStatements.assets'))}
          {groups(of(p.lines, (line) => assets.includes(line)))}
          {row('total assets', t('booksStatements.totalAssets'), p.assets, { total: true })}
        </TableBody>
        <TableBody>
          {heading('liabilities', t('booksStatements.liabilities'))}
          {groups(of(p.lines, (line) => liabilities.includes(line)))}
          {row('total liabilities', t('booksStatements.totalLiabilities'), p.liabilities, { strong: true })}
        </TableBody>
        <TableBody>
          {heading('equity', t('booksStatements.equity'))}
          {groups(of(p.lines, (line) => line === 'capital'))}
          {retainedRows > 0 && heading('retained_earnings', t('booksStatements.lineRetainedEarnings'), true)}
          {retained && accountRows(retained)}
          {computed && row('prior', t('booksLedger.priorEarnings'), p.prior_earnings)}
          {retainedRows > 1 && row('retained total', lineTotal(t('booksStatements.lineRetainedEarnings')), p.retained_earnings, { strong: true })}
          {groups(of(p.lines, (line) => line === 'other_equity'))}
          {row('current', t('booksStatements.currentEarnings'), p.current_earnings)}
          {row('total equity', t('booksStatements.totalEquity'), p.equity, { strong: true })}
          {/* The API shows statements only when assets equal liabilities and equity, so this is its total too. */}
          {row('total', t('booksStatements.totalLiabilitiesAndEquity'), p.assets, { total: true })}
        </TableBody>
      </>
    );
  };

  const income = () => {
    const { income: i } = data;
    const tax = of(i.lines, (line) => line === 'income_tax');
    return (
      <>
        <TableBody>
          {heading('revenue', t('booksStatements.revenue'))}
          {groups(of(i.lines, (line) => line.endsWith('revenue')))}
          {row('total revenue', t('booksStatements.totalRevenue'), i.revenue, { strong: true })}
        </TableBody>
        <TableBody>
          {heading('expenses', t('booksStatements.expenses'))}
          {groups(of(i.lines, (line) => !line.endsWith('revenue') && line !== 'income_tax'))}
          {row('total expenses', t('booksStatements.totalExpenses'), i.expenses, { strong: true })}
        </TableBody>
        <TableBody>
          {row('before tax', t('booksStatements.beforeTax'), i.before_tax, { total: true })}
          {!noTaxFigure && (
            <>
              {groups(tax)}
              {row('tax', t('booksStatements.lineIncomeTax'), i.income_tax, { strong: true })}
              {row('profit', t('booksStatements.profit'), i.profit, { total: true })}
            </>
          )}
        </TableBody>
      </>
    );
  };

  const missing = data.columns.filter((column) => column[view] !== 'ok');
  return (
    <>
      {view === 'income' && data.columns.filter((column) => column.opening_total).map((column) => (
        <Notice key={column.from} tone="info" className="border-b-0">
          {t('booksStatements.openingTotal', { period: labels.months(column), date: fmt.date(data.opening_cut_off ?? '') })}
        </Notice>
      ))}
      <Table aria-label={title}>
        <TableHeader>
          <TableRow>
            <TableHead scope="col" className="pl-5">{t('booksStatements.lineItem')}</TableHead>
            <TableHead scope="col" className="h-auto py-2 pr-2 text-right whitespace-normal max-sm:pr-5">
              {labels.column(chosen)}
              <span aria-hidden className="block text-xs font-normal text-muted-foreground sm:hidden">{labels.column(before)}</span>
            </TableHead>
            <TableHead scope="col" className="h-auto py-2 pr-5 text-right whitespace-normal max-sm:sr-only">{labels.column(before)}</TableHead>
          </TableRow>
        </TableHeader>
        {view === 'position' ? position() : income()}
      </Table>
      {(missing.length > 0 || noTaxFigure) && (
        <div className="space-y-1.5 border-t px-5 py-4 text-sm text-muted-foreground">
          {missing.map((column) => (
            <p key={column.from}>
              {t(REASON[column[view] as keyof typeof REASON], {
                period: labels.column(column),
                date: fmt.date((column[view] === 'before_framework' ? data.emkm_from : data.opening_cut_off) ?? ''),
              })}
            </p>
          ))}
          {noTaxFigure && <p>{t('booksStatements.noIncomeTax')}</p>}
        </div>
      )}
    </>
  );
}

function Statement({ companyId, view, from, to, shown, onStartMonth }: Range & { companyId: string; view: View; shown: number; onStartMonth: (month: number) => void }) {
  const t = useTranslations();
  const fmt = useFormat();
  const { company, can } = useDemo();
  const labels = useLabels(view);
  const load = useLoad(companyId, (id) => read(id, { from, to }));
  const region = useRef<HTMLElement>(null);
  const title = t(view === 'position' ? 'booksStatements.positionTitle' : 'booksStatements.incomeTitle');

  // After "Tampilkan" or a quick choice the answer takes the focus, once it is there.
  useEffect(() => {
    if (shown > 0 && load.status !== 'loading') region.current?.focus();
  }, [shown, load.status]);
  const answered = load.data?.kind === 'statements' ? load.data.data : null;
  useEffect(() => {
    if (answered) onStartMonth(Number(answered.fiscal_year_start.slice(5, 7)));
  }, [answered?.fiscal_year_start]);

  const refusal = (heading: string, body: string, action?: React.ReactNode) => (
    <div role="alert" className="rounded-lg border bg-card">
      <EmptyState title={heading} action={action}>{body}</EmptyState>
    </div>
  );
  const allowed = can('settings');

  return (
    <>
      {/* The live region is there before the answer, so a screen reader hears it arrive. */}
      <p role="status" className="sr-only">
        {answered ? t('booksStatements.loaded', { title, period: labels.column(answered.columns[0]) }) : ''}
      </p>
      <section ref={region} tabIndex={-1} aria-label={title} className="scroll-mt-20">
        <LoadGate load={load}>
          {(answer) => {
            if (answer.kind === 'not_recorded') {
              return refusal(
                t('booksStatements.notRecordedTitle'),
                allowed.ok ? t('booksStatements.notRecordedBody') : `${t('booksStatements.notRecordedOthers')} ${allowed.reason ?? ''}`,
                allowed.ok ? <LinkButton href="/settings#sak-emkm">{t('booksStatements.openSettings')}</LinkButton> : undefined,
              );
            }
            if (answer.kind === 'not_effective') {
              return refusal(t('booksStatements.notEffectiveTitle'), t('booksStatements.notEffectiveBody', { date: fmt.date(answer.since) }));
            }
            if (answer.kind === 'untied') {
              return refusal(t('booksStatements.untiedTitle'), t('booksStatements.untiedBody'), <Button variant="outline" onClick={load.reload}>{t('books.retry')}</Button>);
            }
            const data = answer.data;
            return (
              <article className="rounded-lg border bg-card">
                <header className="border-b px-5 py-4">
                  <p className="text-sm text-muted-foreground">{company.name}</p>
                  <h2 className="mt-0.5 text-lg font-semibold">{title}</h2>
                  <p className="text-sm">
                    {view === 'position'
                      ? t('booksStatements.asOf', { date: fmt.date(data.columns[0].to) })
                      : t('booksStatements.forPeriod', { period: labels.months(data.columns[0]) })}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{t('booksStatements.basis', { date: fmt.date(data.emkm_from) })}</p>
                </header>
                <StatementTable data={data} view={view} title={title} />
              </article>
            );
          }}
        </LoadGate>
      </section>
    </>
  );
}

function StatementView({ companyId, view }: { companyId: string; view: View }) {
  const { from, to, month, go } = useMonths();
  const [startMonth, setStartMonth] = useState<number | null>(null);
  const [shown, setShown] = useState(0);
  return (
    <>
      <Nav query={`?${new URLSearchParams({ from, to })}`} />
      <PeriodForm
        from={from}
        to={to}
        month={month}
        startMonth={startMonth}
        onShow={(range) => {
          go(range);
          setShown((count) => count + 1);
        }}
      />
      <Statement key={`${from} ${to}`} companyId={companyId} view={view} from={from} to={to} shown={shown} onStartMonth={setStartMonth} />
    </>
  );
}

function LiveStatement({ companyId, view }: { companyId: string; view: View }) {
  const t = useTranslations();
  return (
    <>
      <PageHeader title={t('booksStatements.reports')} description={t('booksStatements.intro')} />
      <Suspense fallback={<Loading />}>
        <StatementView companyId={companyId} view={view} />
      </Suspense>
    </>
  );
}

/** A signed-in company reads its own figures; the sample report is for the demo only. */
export function StatementPage({ view, demo }: { view: View; demo: React.ReactNode }) {
  return <LiveOrDemo demo={demo} live={(companyId) => <LiveStatement companyId={companyId} view={view} />} />;
}
