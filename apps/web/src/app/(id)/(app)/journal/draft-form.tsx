'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Choice } from '@/components/choice';
import { LoadGate } from '@/components/books-kit';
import { useSession } from '@/components/session-context';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, Notice, PageHeader, Panel } from '@/components/kit';
import { ApiError } from '@/lib/api';
import { books, type Journal } from '@/lib/books';
import { attemptKey, blankRow, headerOf, linesOf, rowsOf, type Row } from '@/lib/journal-form';
import { parseAmount, rupiah } from '@/lib/money';
import { errorText, useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { LiveOpeningForm } from '../ledger/opening-balances/form';

const LINES_MAX = 100;

/** The local calendar day as YYYY-MM-DD. `toISOString` would give the UTC day. */
export const today = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

function AmountInput({ value, onChange, label }: { value: string; onChange: (text: string) => void; label: string }) {
  return (
    <Input
      inputMode="numeric"
      aria-label={label}
      aria-invalid={parseAmount(value) === null ? true : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="0"
      className="num h-9 bg-card text-right"
    />
  );
}

/** A new draft, or a saved draft being changed. A reversal draft keeps the lines it was made with. */
function JournalForm({ companyId, draft, accounts }: { companyId: string; draft?: Journal; accounts: Awaited<ReturnType<typeof books.allAccounts>> }) {
  const t = useTranslations();
  const router = useRouter();
  const { can } = useDemo();
  const reversal = draft?.source_type === 'reversal';
  // A reversal of an opening set keeps the cut-off date.
  const dateFixed = reversal && draft?.original_source_type === 'opening';
  const [date, setDate] = useState(draft?.entry_date ?? today());
  const [documentDate, setDocumentDate] = useState(draft?.document_date ?? '');
  const [memo, setMemo] = useState(draft?.memo ?? '');
  const [rows, setRows] = useState<Row[]>(rowsOf(draft?.lines));
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  // Postable accounts only: active, no children, and not a receivable or payable control account.
  const parents = new Set(accounts.map((account) => account.parent_id).filter(Boolean));
  const options = accounts.map((account) => ({
    value: account.id,
    label: `${account.code} ${account.name}`,
    disabled: account.status !== 'active' || parents.has(account.id) || account.control_subledger !== 'none',
  }));

  const amounts = rows.map((row) => ({ debit: parseAmount(row.debit), credit: parseAmount(row.credit) }));
  const bad = amounts.some((a) => a.debit === null || a.credit === null);
  const debit = amounts.reduce((sum, a) => sum + (a.debit ?? 0n), 0n);
  const credit = amounts.reduce((sum, a) => sum + (a.credit ?? 0n), 0n);
  const problem = reversal
    ? null
    : rows.length < 2 ? t('booksJournal.tooFewLines')
    : rows.some((row) => !row.account) ? t('journalNew.chooseAccountEveryLine')
    : bad ? t('booksJournal.amountDigitsOnly')
    : amounts.some((a) => ((a.debit ?? 0n) > 0n) === ((a.credit ?? 0n) > 0n)) ? t('journalNew.eachLineMustDebitCredit')
    : debit !== credit ? t('journalNew.debitsCreditsDoNotBalance', { difference: rupiah(debit > credit ? debit - credit : credit - debit) })
    : null;
  const dateProblem = !/^\d{4}-\d{2}-\d{2}$/.test(date) || (documentDate !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(documentDate)) ? t('booksJournal.dateRequired') : null;
  const set = (i: number, patch: Partial<Row>) => setRows(rows.map((row, j) => (j === i ? { ...row, ...patch } : row)));

  const submit = async (e: { preventDefault: () => void }) => {
    e.preventDefault();
    setTried(true);
    if (busy || problem || dateProblem) return;
    setBusy(true);
    try {
      const lines = linesOf(rows, amounts);
      // The same body keeps its key, so a retry after a lost answer is the same write; an edited form is a new one.
      const common = headerOf(date, documentDate, memo);
      const saved = draft
        ? await (async () => {
            const body = { ...common, expected_version: draft.row_version, ...(reversal ? {} : { lines }) };
            return books.saveJournal(companyId, draft.id, { ...body, idempotency_key: attemptKey(attempt, body, () => crypto.randomUUID()) });
          })()
        : await (async () => {
            const body = { ...common, lines };
            return books.createJournal(companyId, { ...body, idempotency_key: attemptKey(attempt, body, () => crypto.randomUUID()) });
          })();
      toast.success(t('booksJournal.draftSaved'));
      router.push(`/journal/${saved.id}`);
    } catch (error) {
      const message = errorText(error);
      toast.error(error instanceof ApiError && error.line ? t('booksOpening.atLine', { line: error.line, message }) : message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <Panel title={t('journalNew.entryDetails')}>
        <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
          <Field label={t('journalNew.date')} htmlFor="date" hint={dateProblem && tried ? dateProblem : dateFixed ? t('booksOpening.reversalDateFixed') : t('booksJournal.lockedMonthHint')}>
            <Input id="date" type="date" value={date} disabled={dateFixed} onChange={(e) => setDate(e.target.value)} aria-invalid={tried && dateProblem ? true : undefined} className="num h-9 bg-card" />
          </Field>
          <Field label={t('journalNew.memo')} htmlFor="memo">
            <Input id="memo" value={memo} maxLength={300} onChange={(e) => setMemo(e.target.value)} className="h-9 bg-card" />
          </Field>
          <Field label={t('booksJournal.documentDate')} htmlFor="document-date" hint={t('booksJournal.documentDateHint')}>
            <Input id="document-date" type="date" value={documentDate} onChange={(e) => setDocumentDate(e.target.value)} className="num h-9 bg-card" />
          </Field>
        </div>
      </Panel>

      <Panel title={t('journalNew.journalLines')} description={dateFixed ? t('booksOpening.reversalLinesFixed') : reversal ? t('booksJournal.reversalLinesFixed') : t('booksJournal.linesHint')} flush>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2.5 pl-5 font-medium">{t('journalNew.account')}</th>
                <th scope="col" className="w-48 px-2 py-2.5 font-medium">{t('booksJournal.lineMemoHeader')}</th>
                <th scope="col" className="w-44 px-2 py-2.5 text-right font-medium">{t('journalNew.debitRp')}</th>
                <th scope="col" className="w-44 px-2 py-2.5 text-right font-medium">{t('journalNew.creditRp')}</th>
                <th scope="col" className="w-14 pr-5"><span className="sr-only">{t('journalNew.discard')}</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i} className="border-b last:border-b-0">
                  <td className="py-2 pl-5">
                    <Choice
                      aria-label={t('journalNew.accountOnLineLinenumber', { lineNumber: i + 1 })}
                      value={row.account}
                      onChange={(value) => set(i, { account: value })}
                      options={options}
                      placeholder={t('journalNew.chooseAnAccount')}
                      className={reversal ? 'pointer-events-none opacity-70' : undefined}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <Input
                      aria-label={t('booksJournal.lineMemo', { lineNumber: i + 1 })}
                      value={row.memo}
                      maxLength={200}
                      disabled={reversal}
                      onChange={(e) => set(i, { memo: e.target.value })}
                      className="h-9 bg-card"
                    />
                  </td>
                  <td className="px-2 py-2">
                    {reversal ? <div className="num px-3 text-right">{rupiah(row.debit || '0')}</div> : <AmountInput label={t('journalNew.debitOnLineLinenumber', { lineNumber: i + 1 })} value={row.debit} onChange={(text) => set(i, { debit: text })} />}
                  </td>
                  <td className="px-2 py-2">
                    {reversal ? <div className="num px-3 text-right">{rupiah(row.credit || '0')}</div> : <AmountInput label={t('journalNew.creditOnLineLinenumber', { lineNumber: i + 1 })} value={row.credit} onChange={(text) => set(i, { credit: text })} />}
                  </td>
                  <td className="py-2 pr-5 text-right">
                    {!reversal && (
                      <Button type="button" variant="ghost" size="icon" disabled={rows.length <= 2} onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={t('booksJournal.removeLine', { lineNumber: i + 1 })}>
                        <Trash2 />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t bg-muted/50">
                <td className="py-3 pl-5">
                  {!reversal && (
                    <Button type="button" variant="outline" className="h-8" disabled={rows.length >= LINES_MAX} onClick={() => setRows([...rows, blankRow()])}>
                      <Plus /> {t('journalNew.addALine')}
                    </Button>
                  )}
                </td>
                <td />
                <td className="num px-2 py-3 pr-[18px] text-right font-semibold">{rupiah(debit)}</td>
                <td className="num px-2 py-3 pr-[18px] text-right font-semibold">{rupiah(credit)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        {!reversal && (
          <div
            role="status"
            className={cn('flex items-center gap-2 border-t px-5 py-3 text-sm', !problem ? 'bg-accent text-accent-foreground' : tried ? 'bg-danger-soft text-destructive' : 'text-muted-foreground')}
          >
            {problem ? <AlertCircle className="size-4" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />}
            {problem ?? t('journalNew.balancedDebitDebittotalEqualsCredit', { debitTotal: rupiah(debit), creditTotal: rupiah(credit) })}
          </div>
        )}
      </Panel>

      <div className="flex flex-wrap items-start gap-3">
        <GuardedButton type="submit" allowed={busy ? { ok: false, reason: t('books.loading') } : can('draft')}>{t('journalNew.saveDraft')}</GuardedButton>
        <Button type="button" variant="ghost" className="h-9" onClick={() => router.back()}>{t('journalNew.cancel')}</Button>
      </div>
    </form>
  );
}

export function LiveJournalForm({ companyId, draftId }: { companyId: string; draftId?: string }) {
  const t = useTranslations();
  const { can } = useDemo();
  const { state } = useSession();
  const me = state.status === 'live' ? state.session.identity.id : null;
  const load = useLoad(companyId, async (company) => ({
    accounts: await books.allAccounts(company),
    draft: draftId ? await books.journal(company, draftId) : undefined,
  }));
  // A draft is changed only by its author, and only while it is a draft.
  const router = useRouter();
  useEffect(() => {
    if (load.data?.draft && load.data.draft.status !== 'draft') router.replace(`/journal/${load.data.draft.id}`);
  }, [load.data, router]);

  // A draft of opening balances is changed on their own form.
  if (load.data?.draft?.source_type === 'opening' && load.data.draft.status === 'draft') {
    return <LiveOpeningForm companyId={companyId} draft={load.data.draft} />;
  }

  return (
    <>
      <PageHeader
        title={draftId ? t('booksJournal.editDraft') : t('journalNew.newJournal')}
        description={t('journalNew.theNewDraftSavedDoes')}
        back={{ href: draftId ? `/journal/${draftId}` : '/journal', label: draftId ? t('booksJournal.journal') : t('appShell.navJournal') }}
      />
      {!can('draft').ok && <Notice tone="info">{can('draft').reason}</Notice>}
      {load.data?.draft && load.data.draft.drafted_by !== me && (
        <Notice tone="info">{t('booksJournal.onlyAuthorChanges', { author: load.data.draft.drafted_by_name ?? '—' })}</Notice>
      )}
      <LoadGate load={load}>
        {({ accounts, draft }) => (draft && draft.status !== 'draft' ? null : <JournalForm companyId={companyId} accounts={accounts} draft={draft} />)}
      </LoadGate>
    </>
  );
}
