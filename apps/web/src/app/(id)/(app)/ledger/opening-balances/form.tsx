'use client';

import { useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Choice } from '@/components/choice';
import { LoadGate } from '@/components/books-kit';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, Notice, PageHeader, Panel } from '@/components/kit';
import { useSession } from '@/components/session-context';
import { ApiError } from '@/lib/api';
import { apiErrorText } from '@/lib/api-errors';
import { books, type Account, type Contact, type Journal, type Openings } from '@/lib/books';
import { attemptKey, blankRow, linesOf, rowsOf, type Row } from '@/lib/journal-form';
import { parseAmount, rupiah } from '@/lib/money';
import { groupIds, lineProblems, LINES_MAX, type Field as LineField } from '@/lib/opening-csv';
import { errorText, useLoad } from '@/lib/use-load';
import { useFormat } from '@/i18n/format-hook';
import { cn } from '@/lib/utils';
import { CsvImport } from './import';

const GRID = 'xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1.3fr)_minmax(0,1fr)_9.5rem_minmax(0,1fr)_minmax(0,1fr)_2.25rem]';

/** The memo the API gives a new set that has none. A save does not add it, so the form does. */
const defaultMemo = (date: string) =>
  // The books are kept in Indonesian whatever the screen language is.
  // eslint-disable-next-line aequitas/no-hardcoded-copy
  `Saldo awal per ${new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))}`;

/** The id of one control or message of a line, for the labels and for moving the focus to a problem. */
const lineId = (i: number, part: LineField | 'problem') => ['line', i, part].join('-');

/** One control of a line. The caption shows where the column headings do not; the control has its own full label. */
function Cell({ caption, children, className }: { caption: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <span aria-hidden className="mb-1 block text-xs text-muted-foreground xl:hidden">{caption}</span>
      {children}
    </div>
  );
}

function Total({ label, value, tone }: { label: string; value: string; tone?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn('num font-semibold', tone && 'text-destructive')}>{value}</dd>
    </div>
  );
}

function OpeningForm({ companyId, draft, accounts, loadedContacts, openings }: { companyId: string; draft?: Journal; accounts: Account[]; loadedContacts: Contact[]; openings: Openings }) {
  const t = useTranslations();
  const fmt = useFormat();
  const router = useRouter();
  const { can } = useDemo();
  const [cutOff, setCutOff] = useState(draft?.entry_date ?? '');
  // A memo that is only the default follows the date again.
  const [memo, setMemo] = useState(draft && !/^Saldo awal per \d{1,2} \p{L}+ \d{4}$/u.test(draft.memo) ? draft.memo : '');
  const [rows, setRows] = useState<Row[]>(rowsOf(draft?.lines));
  const [contacts, setContacts] = useState(loadedContacts);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<{ line?: number; message: string } | null>(null);
  const attempt = useRef<{ body: string; key: string } | null>(null);

  const change = (next: Row[]) => {
    setRows(next);
    setRefused(null);
  };
  const set = (i: number, patch: Partial<Row>) => change(rows.map((row, j) => (j === i ? { ...row, ...patch } : row)));

  const byId = new Map(accounts.map((account) => [account.id, account]));
  const groups = groupIds(accounts);
  const accountOptions = accounts.map((account) => ({
    value: account.id,
    label: `${account.code} ${account.name}`,
    disabled: account.status !== 'active' || groups.has(account.id),
  }));
  const contactOptions = contacts.map((contact) => ({
    value: contact.id,
    label: contact.status === 'active' ? contact.name : t('booksOpening.archivedOption', { label: contact.name }),
    disabled: contact.status !== 'active',
  }));

  const problems = lineProblems(rows, accounts, contacts, cutOff);
  const amounts = rows.map((row) => ({ debit: parseAmount(row.debit), credit: parseAmount(row.credit) }));
  const debit = amounts.reduce((sum, a) => sum + (a.debit ?? 0n), 0n);
  const credit = amounts.reduce((sum, a) => sum + (a.credit ?? 0n), 0n);
  const difference = debit > credit ? debit - credit : credit - debit;
  const dated = /^\d{4}-\d{2}-\d{2}$/.test(cutOff);
  const lineBad = problems.findIndex((found) => found.length > 0);
  const problem = !dated ? t('booksJournal.dateRequired')
    : rows.length < 2 ? t('booksJournal.tooFewLines')
    : lineBad >= 0 ? t('booksOpening.fixLines')
    : difference !== 0n ? t('journalNew.debitsCreditsDoNotBalance', { difference: rupiah(difference) })
    : null;

  const focus = (id: string) => document.getElementById(id)?.focus();

  const submit = async (e: { preventDefault: () => void }) => {
    e.preventDefault();
    setTried(true);
    if (busy) return;
    if (!dated) return focus('cutoff');
    if (lineBad >= 0) return focus(lineId(lineBad, problems[lineBad][0].field));
    if (problem) return focus('totals');
    setBusy(true);
    try {
      const body = { entry_date: cutOff, memo: memo.trim() || defaultMemo(cutOff), lines: linesOf(rows, amounts) };
      // The same body keeps its key, so a retry after a lost answer is the same write.
      const saved = draft
        ? await (async () => {
            const next = { ...body, expected_version: draft.row_version };
            return books.saveJournal(companyId, draft.id, { ...next, idempotency_key: attemptKey(attempt, next, () => crypto.randomUUID()) });
          })()
        : await (async () => {
            const next = { source_type: 'opening' as const, ...body };
            return books.createJournal(companyId, { ...next, idempotency_key: attemptKey(attempt, next, () => crypto.randomUUID()) });
          })();
      toast.success(t('booksOpening.saved'));
      router.push(`/journal/${saved.id}`);
    } catch (error) {
      const line = error instanceof ApiError ? error.line : undefined;
      const message = errorText(error);
      setRefused({ line, message });
      toast.error(line ? t('booksOpening.atLine', { line, message }) : message);
      setBusy(false);
      if (line) focus(lineId(line - 1, 'account'));
    }
  };

  const journalsBefore = openings.first_entry_date;

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      {openings.active_id && <Notice tone="info">{t('booksOpening.draftAfterReversal')}</Notice>}
      <Notice tone="warning" icon={AlertCircle}>{t('booksOpening.taxWarning')}</Notice>
      <Panel title={t('booksOpening.details')}>
        <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
          <Field label={t('booksOpening.cutOff')} htmlFor="cutoff" hint={<span id="cutoff-hint">{t('booksOpening.cutOffHint')}</span>}>
            <Input
              id="cutoff"
              type="date"
              value={cutOff}
              onChange={(e) => {
                setCutOff(e.target.value);
                setRefused(null);
              }}
              aria-invalid={tried && !dated ? true : undefined}
              aria-describedby="cutoff-hint"
              className="num h-9 bg-card"
            />
          </Field>
          <Field label={t('journalNew.memo')} htmlFor="memo" hint={t('booksOpening.memoHint')}>
            <Input id="memo" value={memo} maxLength={300} placeholder={dated ? defaultMemo(cutOff) : ''} onChange={(e) => setMemo(e.target.value)} className="h-9 bg-card" />
          </Field>
        </div>
        <div role="status">
          {journalsBefore && dated && cutOff >= journalsBefore && (
            <p className="mt-3 text-sm text-destructive">{t('booksOpening.mustBeBefore', { date: fmt.date(journalsBefore) })}</p>
          )}
        </div>
        {journalsBefore && <p className="mt-3 text-sm text-muted-foreground">{t('booksOpening.journalsExist', { date: fmt.date(journalsBefore) })}</p>}
        <p className="mt-3 text-sm text-muted-foreground">{t('booksOpening.earningsHint')}</p>
      </Panel>

      <CsvImport companyId={companyId} accounts={accounts} contacts={contacts} cutOff={dated ? cutOff : ''} onContacts={setContacts} onFill={change} />

      <Panel title={t('booksOpening.linesTitle')} description={t('booksOpening.linesHint')} flush>
        <div aria-hidden className={cn('hidden gap-2 border-b px-5 py-2.5 text-xs font-medium text-muted-foreground xl:grid', GRID)}>
          <span>{t('journalNew.account')}</span>
          <span>{t('booksOpening.contact')}</span>
          <span>{t('booksOpening.documentNumber')}</span>
          <span>{t('booksOpening.documentDate')}</span>
          <span className="text-right">{t('journalNew.debitRp')}</span>
          <span className="text-right">{t('journalNew.creditRp')}</span>
        </div>
        <ul>
          {rows.map((row, i) => {
            const line = i + 1;
            const account = row.account ? byId.get(row.account) : undefined;
            const control = !!account && account.control_subledger !== 'none';
            const found = tried ? problems[i] : [];
            const messages = [...new Set(found.map((p) => apiErrorText(p.code))), ...(refused?.line === line ? [refused.message] : [])];
            // A refusal from the server names only the line, so it is marked on the account, where focus goes.
            const invalid = (field: LineField) => (found.some((p) => p.field === field) || (field === 'account' && refused?.line === line) ? true : undefined);
            const described = messages.length ? lineId(i, 'problem') : undefined;
            // On a narrow screen the document controls of an ordinary account are left out; on a wide one they keep the columns aligned.
            const documentCell = control ? undefined : 'max-xl:hidden';
            const remove = (
              <Button type="button" variant="ghost" size="icon" disabled={rows.length <= 2} onClick={() => change(rows.filter((_, j) => j !== i))} aria-label={t('booksJournal.removeLine', { lineNumber: line })}>
                <Trash2 />
              </Button>
            );
            return (
              <li key={i} className="border-b px-5 py-3 last:border-b-0">
                <div className="mb-1 flex items-center justify-between xl:hidden">
                  <span className="text-xs font-semibold">{t('booksOpening.lineLabel', { line })}</span>
                  {remove}
                </div>
                <div className={cn('grid grid-cols-2 items-start gap-2 sm:grid-cols-3', GRID)}>
                  <Cell caption={t('journalNew.account')} className="col-span-2 sm:col-span-3 xl:col-span-1">
                    <Choice
                      id={lineId(i, 'account')}
                      aria-label={t('booksOpening.accountOnLine', { line })}
                      aria-invalid={invalid('account')}
                      aria-describedby={described}
                      value={row.account}
                      onChange={(id) => set(i, { account: id, ...(byId.get(id)?.control_subledger === 'none' ? { contact: null, documentRef: '', documentDate: '' } : {}) })}
                      options={accountOptions}
                      placeholder={t('journalNew.chooseAnAccount')}
                    />
                  </Cell>
                  <Cell caption={t('booksOpening.contact')} className={cn('col-span-2 sm:col-span-1', documentCell)}>
                    <Choice
                      id={lineId(i, 'contact')}
                      aria-label={t('booksOpening.contactOnLine', { line })}
                      aria-invalid={invalid('contact')}
                      aria-describedby={described}
                      disabled={!control}
                      value={row.contact}
                      onChange={(id) => set(i, { contact: id })}
                      options={contactOptions}
                      placeholder="—"
                    />
                  </Cell>
                  <Cell caption={t('booksOpening.documentNumber')} className={documentCell}>
                    <Input
                      id={lineId(i, 'ref')}
                      aria-label={t('booksOpening.refOnLine', { line })}
                      aria-invalid={invalid('ref')}
                      aria-describedby={described}
                      disabled={!control}
                      value={row.documentRef}
                      maxLength={60}
                      onChange={(e) => set(i, { documentRef: e.target.value })}
                      className="h-9 bg-card"
                    />
                  </Cell>
                  <Cell caption={t('booksOpening.documentDate')} className={documentCell}>
                    <Input
                      id={lineId(i, 'date')}
                      type="date"
                      aria-label={t('booksOpening.dateOnLine', { line })}
                      aria-invalid={invalid('date')}
                      aria-describedby={described}
                      disabled={!control}
                      value={row.documentDate}
                      onChange={(e) => set(i, { documentDate: e.target.value })}
                      className="num h-9 bg-card"
                    />
                    {/* The month as a word: a browser shows the date box in its own order. */}
                    {row.documentDate && <span className="num mt-1 block text-xs text-muted-foreground">{fmt.date(row.documentDate)}</span>}
                  </Cell>
                  {(['debit', 'credit'] as const).map((side) => (
                    <Cell key={side} caption={side === 'debit' ? t('journalNew.debitRp') : t('journalNew.creditRp')} className={side === 'debit' ? 'sm:col-start-1 xl:col-start-auto' : undefined}>
                      <Input
                        id={lineId(i, side)}
                        inputMode="numeric"
                        aria-label={side === 'debit' ? t('booksOpening.debitOnLine', { line }) : t('booksOpening.creditOnLine', { line })}
                        aria-invalid={invalid(side) || parseAmount(row[side]) === null ? true : undefined}
                        aria-describedby={described}
                        value={row[side]}
                        onChange={(e) => set(i, { [side]: e.target.value })}
                        placeholder="0"
                        className="num h-9 bg-card text-right"
                      />
                    </Cell>
                  ))}
                  <div className="max-xl:hidden">{remove}</div>
                </div>
                {messages.length > 0 && (
                  <p id={lineId(i, 'problem')} role="alert" className="mt-1.5 text-sm text-destructive">
                    {t('booksOpening.atLine', { line, message: messages.join(' ') })}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap items-center gap-3 border-t px-5 py-3">
          <Button type="button" variant="outline" className="h-8" disabled={rows.length >= LINES_MAX} onClick={() => change([...rows, blankRow()])}>
            <Plus /> {t('journalNew.addALine')}
          </Button>
          {rows.length >= LINES_MAX && <span className="text-xs text-muted-foreground">{t('booksOpening.atMost')}</span>}
        </div>
        {/* Stays at the bottom of the window while a long list scrolls. */}
        <div id="totals" tabIndex={-1} className="sticky bottom-0 z-10 rounded-b-lg border-t bg-card px-5 py-3 text-sm">
          <dl className="flex flex-wrap gap-x-8 gap-y-2">
            <Total label={t('booksOpening.totalDebit')} value={rupiah(debit)} />
            <Total label={t('booksOpening.totalCredit')} value={rupiah(credit)} />
            <Total label={t('booksOpening.difference')} value={rupiah(difference)} tone={difference !== 0n} />
          </dl>
          <div role="status" className={cn('mt-1.5 flex items-center gap-2', tried && problem ? 'text-destructive' : 'text-muted-foreground')}>
            {problem ? (tried && <><AlertCircle className="size-4 shrink-0" aria-hidden />{problem}</>) : <><CheckCircle2 className="size-4 shrink-0" aria-hidden />{t('journalNew.balancedDebitDebittotalEqualsCredit', { debitTotal: rupiah(debit), creditTotal: rupiah(credit) })}</>}
          </div>
        </div>
      </Panel>

      {refused && !refused.line && <Notice tone="danger" icon={AlertCircle}><span role="alert">{refused.message}</span></Notice>}
      <div className="flex flex-wrap items-start gap-3">
        <GuardedButton type="submit" allowed={busy ? { ok: false, reason: t('books.loading') } : can('draft')}>{t('journalNew.saveDraft')}</GuardedButton>
        <Button type="button" variant="ghost" className="h-9" onClick={() => router.back()}>{t('journalNew.cancel')}</Button>
      </div>
    </form>
  );
}

/** A new opening set, or a saved draft of one (opened from the journal page). */
export function LiveOpeningForm({ companyId, draft }: { companyId: string; draft?: Journal }) {
  const t = useTranslations();
  const { can } = useDemo();
  const { state } = useSession();
  const me = state.status === 'live' ? state.session.identity.id : null;
  const load = useLoad(companyId, async (company) => {
    const [accounts, contacts, openings] = await Promise.all([books.allAccounts(company), books.allContacts(company), books.openings(company)]);
    return { accounts, contacts, openings };
  });

  return (
    <>
      <PageHeader
        title={draft ? t('booksOpening.editTitle') : t('booksOpening.newTitle')}
        description={t('booksOpening.intro')}
        back={draft ? { href: `/journal/${draft.id}`, label: t('booksJournal.journal') } : { href: '/ledger/opening-balances', label: t('booksOpening.tab') }}
      />
      {!can('draft').ok && <Notice tone="info">{can('draft').reason}</Notice>}
      {draft && draft.drafted_by !== me && <Notice tone="info">{t('booksJournal.onlyAuthorChanges', { author: draft.drafted_by_name ?? '—' })}</Notice>}
      <LoadGate load={load}>
        {({ accounts, contacts, openings }) => <OpeningForm companyId={companyId} draft={draft} accounts={accounts} loadedContacts={contacts} openings={openings} />}
      </LoadGate>
    </>
  );
}
