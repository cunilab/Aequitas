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
import { useDemo } from './demo-context';
import { EmptyState } from './kit';

type Loaded<T> = { status: 'loading' | 'error' | 'ready'; data?: T; error?: string; reload: () => void };

/** Loading, error with retry, or the loaded data. A failed load never shows sample rows. */
export function LoadGate<T>({ load, children }: { load: Loaded<T>; children: (data: T) => ReactNode }) {
  const t = useTranslations();
  if (load.status === 'loading') {
    return (
      <div role="status" className="rounded-lg border bg-card px-5 py-10 text-center text-sm text-muted-foreground">
        {t('books.loading')}
      </div>
    );
  }
  if (load.status === 'error') {
    return (
      <div role="alert" className="rounded-lg border bg-card">
        <EmptyState icon={AlertCircle} title={t('books.loadFailed')} action={<Button variant="outline" onClick={load.reload}>{t('books.retry')}</Button>}>
          {load.error}
        </EmptyState>
      </div>
    );
  }
  return <>{children(load.data as T)}</>;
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
} as const;

const FIELD = {
  code: 'books.fieldCode',
  name: 'books.fieldName',
  kind: 'books.fieldKind',
  control_subledger: 'books.fieldControl',
  status: 'books.fieldStatus',
  address: 'books.fieldAddress',
  email: 'books.fieldEmail',
  solo_override: 'books.fieldSolo',
  fiscal_year_start_month: 'books.fieldFiscalStart',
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
} as const;

const isField = (key: string): key is keyof typeof FIELD => key in FIELD;
export const isValue = (value: string): value is keyof typeof VALUE => value in VALUE;

/** Revision list of one record, newest first, fetched when opened and paged with "older". */
export function LiveHistory({ path, record }: { path: string; record: string }) {
  const t = useTranslations();
  const fmt = useFormat();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');

  const fetchPage = (before: number | null) => {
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
    if (typeof value === 'string' && isValue(value) && key !== 'name') return t(VALUE[value]);
    return value === null || value === '' ? '—' : String(value);
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => { setOpen(true); setItems([]); fetchPage(null); }}>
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
                    <time dateTime={item.at} className="text-xs text-muted-foreground">{fmt.dateTime(item.at)}</time>
                  </div>
                  <p className="text-xs text-muted-foreground">{item.actor_name ?? t('books.system')}</p>
                  {item.reason && <p className="mt-1.5">{item.reason}</p>}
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
      toast.error(errorText(error));
      // A conflict means another person changed the record: show their version.
      if (error instanceof ApiError && error.status === 409) reload();
      return false;
    }
  };
}

/**
 * Live session: the live screen for the active company, rebuilt from scratch when the company
 * changes. No session (the local demo): the old demo screen.
 */
export function LiveOrDemo({ demo, live }: { demo: ReactNode; live: (companyId: string) => ReactNode }) {
  const { live: isLive, session } = useDemo();
  if (!isLive) return <>{demo}</>;
  const companyId = session?.company?.id;
  return companyId ? <Fragment key={companyId}>{live(companyId)}</Fragment> : null;
}
