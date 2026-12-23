'use client';

import { Fragment, useState, type ReactNode } from 'react';
import { AlertCircle, History } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { ApiError } from '@/lib/api';
import { loadHistory, type HistoryItem } from '@/lib/books';
import { errorText } from '@/lib/use-load';
import { useFormat } from '@/i18n/format-hook';
import { demoSwitcher } from '@/lib/demo-flag';
import { journalNumber, rupiah, sumAmounts } from '@/lib/money';
import { EmptyState } from './kit';
import { useSession } from './session-context';

type Loaded<T> = { status: 'loading' | 'error' | 'ready'; data?: T; error?: string; reload: () => void };

export function Loading() {
  const t = useTranslations();
  return (
    <div role="status" className="rounded-lg border bg-card px-5 py-10 text-center text-sm text-muted-foreground">
      {t('books.loading')}
    </div>
  );
}

function Failed({ error, retry }: { error?: string; retry: () => void }) {
  const t = useTranslations();
  return (
    <div role="alert" className="rounded-lg border bg-card">
      <EmptyState icon={AlertCircle} title={t('books.loadFailed')} action={<Button variant="outline" onClick={retry}>{t('books.retry')}</Button>}>
        {error}
      </EmptyState>
    </div>
  );
}

/** Loading, error with retry, or the loaded data. A failed load never shows sample rows. */
export function LoadGate<T>({ load, children }: { load: Loaded<T>; children: (data: T) => ReactNode }) {
  if (load.status === 'loading') return <Loading />;
  if (load.status === 'error') return <Failed error={load.error} retry={load.reload} />;
  return <>{children(load.data as T)}</>;
}

/** The next page of a list, when there is one. A failed page keeps the rows already shown. */
export function LoadMore({ next, busy, error, onMore }: { next: unknown; busy: boolean; error?: string; onMore: () => void }) {
  const t = useTranslations();
  if (next === null || next === undefined) return null;
  return (
    <div className="mt-4 flex flex-col items-center gap-2">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button variant="outline" disabled={busy} onClick={onMore}>{busy ? t('books.loading') : t('books.loadMore')}</Button>
    </div>
  );
}

const ACTION = {
  create: 'books.actionCreate',
  update: 'books.actionUpdate',
  archive: 'books.actionArchive',
  reactivate: 'books.actionReactivate',
  lock: 'books.actionLock',
  reopen: 'books.actionReopen',
  seed: 'books.actionSeed',
  solo_on: 'books.actionSoloOn',
  solo_off: 'books.actionSoloOff',
  emkm_record: 'books.actionEmkmRecord',
  emkm_withdraw: 'books.actionEmkmWithdraw',
  save: 'books.actionSave',
  notes_save: 'books.actionNotesSave',
  post: 'books.actionPost',
  discard: 'books.actionDiscard',
} as const;

// Reasons written by the database triggers; stored in English, so translated on screen.
const SYSTEM_REASON = {
  'company created': 'books.reasonCompanyCreated',
  'starter chart': 'books.reasonStarterChart',
} as const;

const FIELD = {
  code: 'books.fieldCode',
  name: 'books.fieldName',
  kind: 'books.fieldKind',
  control_subledger: 'books.fieldControl',
  status: 'books.fieldStatus',
  statement_line: 'books.fieldStatementLine',
  sections: 'books.fieldNotes',
  emkm_from: 'books.fieldEmkmFrom',
  address: 'books.fieldAddress',
  email: 'books.fieldEmail',
  solo_override: 'books.fieldSolo',
  fiscal_year_start_month: 'books.fieldFiscalStart',
  entry_date: 'books.fieldEntryDate',
  memo: 'books.fieldMemo',
  ledger_seq: 'books.fieldNumber',
  self_posted: 'books.fieldSelfPosted',
  lines: 'books.fieldLines',
} as const;

export const VALUE = {
  active: 'books.valueActive',
  archived: 'books.valueArchived',
  open: 'books.valueOpen',
  locked: 'books.valueLocked',
  asset: 'books.kindAsset',
  liability: 'books.kindLiability',
  equity: 'books.kindEquity',
  revenue: 'books.kindRevenue',
  expense: 'books.kindExpense',
  customer: 'books.kindCustomer',
  supplier: 'books.kindSupplier',
  both: 'books.kindBoth',
  other: 'books.kindOther',
  none: 'books.controlNone',
  ar: 'books.controlAr',
  ap: 'books.controlAp',
  cash: 'booksStatements.lineCash',
  receivable: 'booksStatements.lineReceivable',
  inventory: 'booksStatements.lineInventory',
  fixed_asset: 'booksStatements.lineFixedAsset',
  other_asset: 'booksStatements.lineOtherAsset',
  payable: 'booksStatements.linePayable',
  bank_loan: 'booksStatements.lineBankLoan',
  other_liability: 'booksStatements.lineOtherLiability',
  capital: 'booksStatements.lineCapital',
  retained_earnings: 'booksStatements.lineRetainedEarnings',
  other_equity: 'booksStatements.lineOtherEquity',
  operating_revenue: 'booksStatements.lineOperatingRevenue',
  other_revenue: 'booksStatements.lineOtherRevenue',
  operating_expense: 'booksStatements.lineOperatingExpense',
  finance_cost: 'booksStatements.lineFinanceCost',
  other_expense: 'booksStatements.lineOtherExpense',
  income_tax: 'booksStatements.lineIncomeTax',
  draft: 'books.valueDraft',
  posted: 'books.valuePosted',
  discarded: 'books.valueDiscarded',
} as const;

// What a person typed is shown as typed, also when it reads like one of the values above.
const FREE_TEXT = new Set(['code', 'name', 'memo', 'address', 'email']);

const isField = (key: string): key is keyof typeof FIELD => key in FIELD;
export const isValue = (value: string): value is keyof typeof VALUE => value in VALUE;

/** Revision list of one record, newest first, fetched when opened and paged with "older". */
export function LiveHistory({ path, record }: { path: string; record: string }) {
  const t = useTranslations();
  const fmt = useFormat();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');

  const fetchPage = (before: string | null) => {
    setState('loading');
    loadHistory(path, before).then(
      (page) => {
        setItems((current) => (before === null ? page.items : [...current, ...page.items]));
        setNext(page.next_before);
        setState('ready');
      },
      (failure: unknown) => {
        setError(errorText(failure));
        setState('error');
      },
    );
  };

  const show = (value: unknown, key: string) => {
    if (typeof value === 'boolean') return value ? t('books.valueYes') : t('books.valueNo');
    // Journal snapshots: the number is the ledger sequence as text, the lines are summed in BigInt.
    if (key === 'ledger_seq' && typeof value === 'string') return journalNumber(value);
    if (key === 'lines' && Array.isArray(value)) {
      const debits = value.map((line) => String((line as { debit?: string }).debit ?? '0'));
      return t('books.historyLines', { count: value.length, total: rupiah(sumAmounts(debits)) });
    }
    // Notes: each section as typed.
    if (key === 'sections' && Array.isArray(value)) {
      return value.length === 0 ? '—' : (value as { title?: string; body?: string }[]).map((section, at) => (
        <span key={at} className="mb-2 block">
          <span className="font-medium">{section.title}</span>
          <span className="block whitespace-pre-wrap">{section.body}</span>
        </span>
      ));
    }
    // No line chosen: the account is on its default line.
    if (key === 'statement_line' && value === null) return t('books.valueDefault');
    if (key === 'emkm_from' && typeof value === 'string') return fmt.date(value);
    if (typeof value === 'string' && isValue(value) && !FREE_TEXT.has(key)) return t(VALUE[value]);
    return value === null || value === '' ? '—' : String(value);
  };

  return (
    <>
      <Button variant="outline" className="h-9 px-3.5" onClick={() => { setOpen(true); setItems([]); fetchPage(null); }}>
        <History /> {t('books.history')}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{t('books.historyTitle')}</SheetTitle>
            <SheetDescription>{record}</SheetDescription>
          </SheetHeader>
          <div className="space-y-4 px-4 pb-6">
            {state === 'error' && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {state === 'ready' && items.length === 0 && <p className="text-sm text-muted-foreground">{t('books.historyEmpty')}</p>}
            <ol className="space-y-4">
              {items.map((item) => (
                <li key={item.version} className="rounded-md border p-3 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium">
                      {t('books.version', { version: item.version })} · {item.action in ACTION ? t(ACTION[item.action as keyof typeof ACTION]) : item.action}
                    </span>
                    <time dateTime={item.at} className="text-xs text-muted-foreground">{fmt.signInAt(item.at)}</time>
                  </div>
                  <p className="text-xs text-muted-foreground">{item.actor_name ?? t('books.system')}</p>
                  {item.reason && <p className="mt-1.5">{item.actor_id === 'system' && item.reason in SYSTEM_REASON ? t(SYSTEM_REASON[item.reason as keyof typeof SYSTEM_REASON]) : item.reason}</p>}
                  <dl className="mt-2 space-y-1">
                    {Object.entries(item.snapshot ?? {}).filter(([key]) => isField(key)).map(([key, value]) => (
                      <div key={key} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-2">
                        <dt className="text-muted-foreground">{t(FIELD[key as keyof typeof FIELD])}</dt>
                        <dd className="min-w-0 break-words">{show(value, key)}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ol>
            {state === 'loading' && <p role="status" className="text-sm text-muted-foreground">{t('books.loading')}</p>}
            {state === 'ready' && next !== null && (
              <Button variant="outline" onClick={() => fetchPage(next)}>{t('books.historyOlder')}</Button>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

/** Run one write. Success toasts the saved message and reloads; a failure toasts the API error and never claims success. */
export function useSave(reload: () => void) {
  return async (write: () => Promise<unknown>, saved: string): Promise<boolean> => {
    try {
      await write();
      toast.success(saved);
      reload();
      return true;
    } catch (error) {
      const message = errorText(error);
      toast.error(message, { id: message });
      // A conflict means another person changed the record: show their version.
      if (error instanceof ApiError && error.status === 409) reload();
      return false;
    }
  };
}

/**
 * The live screen for the active company, rebuilt from scratch when the company changes.
 * The demo screen shows only in explicit demo mode (a dev build started with the demo switcher).
 * While the session resolves, when it is signed out, or when it failed, the screen reads loading or
 * failed and never runs a demo lookup or shows sample records.
 */
export function LiveOrDemo({ demo, live }: { demo: ReactNode; live: (companyId: string) => ReactNode }) {
  const { state, refresh } = useSession();
  if (state.status === 'live') {
    const companyId = state.session.company?.id;
    return companyId ? <Fragment key={companyId}>{live(companyId)}</Fragment> : null;
  }
  if (state.status === 'offline') {
    return demoSwitcher ? <>{demo}</> : <Failed retry={() => void refresh()} />;
  }
  return <Loading />;
}
