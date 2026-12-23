import { api } from './api';

export type AccountKind = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
export type RecordStatus = 'active' | 'archived';
export type ContactKind = 'customer' | 'supplier' | 'both' | 'other';

/** The statement lines of each kind, in the order of `STATEMENT_LINES` in crates/core/src/accounts. */
export const STATEMENT_LINES = {
  asset: ['cash', 'receivable', 'inventory', 'fixed_asset', 'other_asset'],
  liability: ['payable', 'bank_loan', 'other_liability'],
  equity: ['capital', 'retained_earnings', 'other_equity'],
  revenue: ['operating_revenue', 'other_revenue'],
  expense: ['operating_expense', 'finance_cost', 'other_expense', 'income_tax'],
} as const satisfies Record<AccountKind, readonly string[]>;
export type StatementLine = (typeof STATEMENT_LINES)[AccountKind][number];

export type Account = {
  id: string;
  code: string;
  name: string;
  kind: AccountKind;
  parent_id: string | null;
  control_subledger: 'none' | 'ar' | 'ap';
  /** The line the account is on in the statements, chosen or by default. */
  statement_line: StatementLine;
  status: RecordStatus;
  row_version: string;
};

export type Contact = {
  id: string;
  name: string;
  kind: ContactKind;
  address: string;
  email: string;
  status: RecordStatus;
  row_version: string;
};

export type Period = { id: string; year: number; month: number; status: 'open' | 'locked'; row_version: string };

/** `emkm_from` is the date from which the company recorded that it uses SAK EMKM; null is not recorded. */
export type LedgerSettings = { solo_override: boolean; fiscal_year_start_month: number; emkm_from: string | null; row_version: string };

export type HistoryItem = {
  version: string;
  action: string;
  snapshot: Record<string, unknown> | null;
  actor_id: string;
  actor_name: string | null;
  at: string;
  reason: string | null;
};

export type JournalStatus = 'draft' | 'posted' | 'discarded';

export type JournalLine = {
  line_no: number;
  account_id: string;
  account_code: string;
  account_name: string;
  contact_id: string | null;
  contact_name: string | null;
  debit: string;
  credit: string;
  memo: string;
  /** The open document behind a receivable or payable line of an opening set. */
  document_ref: string | null;
  document_date: string | null;
};

/** Amounts, the sequence and the version are decimal text: they can exceed 2^53. `number` is the label, null for a draft. */
export type Journal = {
  id: string;
  status: JournalStatus;
  row_version: string;
  entry_date: string;
  document_date: string | null;
  memo: string;
  source_type: 'manual' | 'reversal' | 'opening' | string;
  reversal_of_entry_id: string | null;
  /** On a reversal: what its original is, and its date. */
  original_source_type?: string | null;
  original_entry_date?: string | null;
  number: string | null;
  ledger_seq: string | null;
  total: string | null;
  line_count: number;
  drafted_by: string;
  drafted_by_name: string | null;
  drafted_at: string;
  posted_by: string | null;
  posted_by_name: string | null;
  posted_at: string | null;
  self_posted: boolean | null;
  reversal_id?: string | null;
  reversal_status?: JournalStatus | null;
  reversal_number?: string | null;
  lines?: JournalLine[];
};

export type JournalLineInput = { account_id: string; contact_id?: string; debit: string; credit: string; memo?: string; document_ref?: string; document_date?: string };

export type Openings = {
  active_id: string | null;
  /** The first date a cut-off cannot reach, or null when no posted journal is in the way. */
  first_entry_date: string | null;
  items: Journal[];
};

/** What a write answers: the row's identity, state and version. Read the journal for the rest. A retry gets the same answer. */
export type JournalResult = {
  id: string;
  status: JournalStatus;
  row_version: string;
  ledger_seq: string | null;
  posted_at: string | null;
  self_posted: boolean | null;
  number: string | null;
};

export type Sides = { debit: string; credit: string };
type Columns = { opening: Sides; movement: Sides; closing: Sides };

/** `opening` and `closing` are net on one side, `movement` is gross. `prior_earnings` is computed and has no journal. */
export type TrialBalance = {
  from: string;
  to: string;
  fiscal_year_start: string;
  rows: Array<Columns & { account_id: string; code: string; name: string; kind: AccountKind; status: RecordStatus }>;
  prior_earnings: Sides | null;
  totals: Columns;
  /** Date of the active opening set: figures up to it are one total, not monthly activity. */
  opening_cut_off: string | null;
};

export type LedgerLine = {
  entry_id: string;
  entry_date: string;
  number: string;
  memo: string;
  source_type: string;
  line_no: number;
  line_memo: string;
  contact_name: string | null;
  debit: string;
  credit: string;
  balance: string;
};

/** Balances are debit minus credit. A changed `posted_seq` between pages means something was posted. */
export type LedgerPage = {
  account: Account;
  opening: string;
  closing: string;
  posted_seq: string;
  opening_cut_off: string | null;
  items: LedgerLine[];
  next: { after_date: string; after_seq: string; after_line: number } | null;
};

/** The next page's position, and the `posted_seq` the first page was read at. */
export type LedgerCursor = NonNullable<LedgerPage['next']> & { posted_seq: string };

/** The chosen months and the same number before them. A column that is not shown is null in every figure. */
export type Amounts = [string | null, string | null];

export type StatementRow = { account_id: string; code: string; name: string; status: RecordStatus; amounts: Amounts };
export type StatementGroup = { line: StatementLine; amounts: Amounts; accounts: StatementRow[] };

/** `ok`, or why the column is not shown. */
export type NoteSection = { title: string; body: string };
/** `row_version` is null until the first save of the period. */
export type Notes = { row_version: string | null; sections: NoteSection[] };

export type ColumnState = 'ok' | 'before_framework' | 'before_cut_off' | 'opening_total_only' | 'no_entries';

export type Statements = {
  emkm_from: string;
  fiscal_year_start: string;
  opening_cut_off: string | null;
  columns: { from: string; to: string; position: ColumnState; income: ColumnState; opening_total: boolean }[];
  position: {
    lines: StatementGroup[];
    prior_earnings: Amounts;
    retained_earnings: Amounts;
    current_earnings: Amounts;
    assets: Amounts;
    liabilities: Amounts;
    equity: Amounts;
  };
  income: { lines: StatementGroup[]; revenue: Amounts; expenses: Amounts; before_tax: Amounts; income_tax: Amounts; profit: Amounts };
};

type CustomerAuditEvent = {
  id: string;
  at: string;
  actor_kind: string;
  actor_name: string | null;
  action: string;
  target: string;
  target_label: string;
  reason: string | null;
};

type Keyed = { idempotency_key: string };

export type Page<T> = { items: T[]; next: unknown };
type Item<T> = { item: T };

const PAGE = 50;

function root(companyId: string) {
  return `/api/companies/${encodeURIComponent(companyId)}`;
}

function post<T>(path: string, body: unknown) {
  return api<Item<T>>(path, { method: 'POST', body: JSON.stringify(body) }).then((result) => result.item);
}

/** One page. `cursor` is the `next` of the previous page (null for the first) and `extra` any filter. */
function listPage<T>(path: string, extra: string, cursor: string | null) {
  return api<Page<T>>(`${path}?limit=${PAGE}${extra}${cursor ? `&${cursor}` : ''}`);
}

/** The top bar reads the current month's status: it listens for this to read it again after a lock, reopen or new month. */
export const PERIODS_CHANGED = 'aequitas:periods-changed';
function periodsChanged<T>(result: T) {
  window.dispatchEvent(new Event(PERIODS_CHANGED));
  return result;
}

export const books = {
  audit: (company: string, next: unknown, locale: string) =>
    listPage<CustomerAuditEvent>(`${root(company)}/audit`, locale ? `&locale=${encodeURIComponent(locale)}` : '', next === null ? null : `before=${encodeURIComponent(String(next))}`),
  accounts: (company: string, next: unknown) =>
    listPage<Account>(`${root(company)}/accounts`, '', next === null ? null : `after=${encodeURIComponent(String(next))}`),
  createAccount: (company: string, body: { code: string; name: string; kind: AccountKind; control?: 'none' | 'ar' | 'ap'; parent_id?: string; statement_line?: StatementLine }) =>
    post<Account>(`${root(company)}/accounts`, body),
  editAccount: (company: string, id: string, body: { code: string; name: string; statement_line?: StatementLine; expected_version: string; reason?: string }) =>
    post<Account>(`${root(company)}/accounts/${encodeURIComponent(id)}`, body),
  setAccountStatus: (company: string, id: string, action: 'archive' | 'reactivate', body: { expected_version: string; reason: string }) =>
    post<Account>(`${root(company)}/accounts/${encodeURIComponent(id)}/${action}`, body),

  contacts: (company: string, next: unknown, search: string) => {
    const cursor = next as { name: string; id: string } | null;
    return listPage<Contact>(
      `${root(company)}/contacts`,
      search ? `&q=${encodeURIComponent(search)}` : '',
      cursor ? `after_name=${encodeURIComponent(cursor.name)}&after_id=${encodeURIComponent(cursor.id)}` : null,
    );
  },
  contact: (company: string, id: string) => api<Item<Contact>>(`${root(company)}/contacts/${encodeURIComponent(id)}`).then((result) => result.item),
  createContact: (company: string, body: { name: string; kind: ContactKind; address: string; email: string }) =>
    post<Contact>(`${root(company)}/contacts`, body),
  editContact: (company: string, id: string, body: { name: string; kind: ContactKind; address: string; email: string; expected_version: string; reason?: string }) =>
    post<Contact>(`${root(company)}/contacts/${encodeURIComponent(id)}`, body),
  setContactStatus: (company: string, id: string, action: 'archive' | 'reactivate', body: { expected_version: string; reason: string }) =>
    post<Contact>(`${root(company)}/contacts/${encodeURIComponent(id)}/${action}`, body),

  periods: (company: string, next: unknown) =>
    listPage<Period>(`${root(company)}/periods`, '', next === null ? null : `after=${encodeURIComponent(String(next))}`),
  /** The period row of one month (`YYYY-MM`), or null when none was created: that month is open. One small page, no new route. */
  periodOf: async (company: string, id: string) => {
    const [year, month] = id.split('-').map(Number);
    const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
    const page = await api<Page<Period>>(`${root(company)}/periods?limit=1&after=${next}`);
    return page.items[0]?.id === id ? page.items[0] : null;
  },
  createPeriod: (company: string, body: { year: number; month: number }) => post<Period>(`${root(company)}/periods`, body).then(periodsChanged),
  setPeriodLock: (company: string, id: string, action: 'lock' | 'reopen', body: { expected_version: string; reason: string }) =>
    post<Period>(`${root(company)}/periods/${encodeURIComponent(id)}/${action}`, body).then(periodsChanged),

  /** Journals of one status. The cursor is the last row's date and id; `status` rides in the `search` slot of usePaged. */
  journals: (company: string, next: unknown, status: string) => {
    const cursor = next as { date: string; id: string } | null;
    return listPage<Journal>(
      `${root(company)}/journals`,
      `&status=${encodeURIComponent(status)}`,
      cursor ? `after_date=${encodeURIComponent(cursor.date)}&after_id=${encodeURIComponent(cursor.id)}` : null,
    );
  },
  journal: (company: string, id: string) => api<Item<Journal>>(`${root(company)}/journals/${encodeURIComponent(id)}`).then((result) => result.item),
  openings: (company: string) => api<Openings>(`${root(company)}/opening-balances`),
  createJournal: (company: string, body: { source_type?: 'opening'; entry_date: string; document_date?: string; memo: string; lines: JournalLineInput[] } & Keyed) =>
    post<JournalResult>(`${root(company)}/journals`, body),
  saveJournal: (company: string, id: string, body: { entry_date: string; document_date?: string; memo: string; lines?: JournalLineInput[]; expected_version: string } & Keyed) =>
    post<JournalResult>(`${root(company)}/journals/${encodeURIComponent(id)}/save`, body),
  discardJournal: (company: string, id: string, body: { expected_version: string; reason: string } & Keyed) =>
    post<JournalResult>(`${root(company)}/journals/${encodeURIComponent(id)}/discard`, body),
  postJournal: (company: string, id: string, body: { expected_version: string } & Keyed) =>
    post<JournalResult>(`${root(company)}/journals/${encodeURIComponent(id)}/post`, body),
  reverseJournal: (company: string, id: string, body: { entry_date: string } & Keyed) =>
    post<JournalResult>(`${root(company)}/journals/${encodeURIComponent(id)}/reverse`, body),
  /**
   * Every contact, archived ones included, for the opening form and its CSV.
   * shortcut: 100 a request; above about 2,000 contacts the form needs a search box instead.
   */
  allContacts: async (company: string) => {
    const items: Contact[] = [];
    let cursor = '';
    for (;;) {
      const page = await api<Page<Contact>>(`${root(company)}/contacts?limit=100${cursor}`);
      items.push(...page.items);
      const next = page.next as { name: string; id: string } | null;
      if (!next) return items;
      cursor = `&after_name=${encodeURIComponent(next.name)}&after_id=${encodeURIComponent(next.id)}`;
    }
  },
  /** The whole chart for a picker: pages until the API has no more. */
  allAccounts: async (company: string) => {
    const items: Account[] = [];
    let next: unknown = null;
    do {
      const page: Page<Account> = await books.accounts(company, next);
      items.push(...page.items);
      next = page.next ?? null;
    } while (next !== null);
    return items;
  },

  trialBalance: (company: string, from: string, to: string) =>
    api<TrialBalance>(`${root(company)}/trial-balance?${new URLSearchParams({ from, to })}`),
  ledger: (company: string, range: { account: string; from: string; to: string }, cursor: LedgerCursor | null) => {
    const after: Record<string, string> = cursor ? { after_date: cursor.after_date, after_seq: cursor.after_seq, after_line: String(cursor.after_line) } : {};
    return api<LedgerPage>(`${root(company)}/ledger?${new URLSearchParams({ ...range, ...after, limit: String(PAGE) })}`);
  },

  statements: (company: string, from: string, to: string) => api<Statements>(`${root(company)}/statements?${new URLSearchParams({ from, to })}`),

  /** `period` is `YYYY-MM_YYYY-MM`. */
  notes: (company: string, period: string) => api<Notes>(`${root(company)}/statement-notes/${period}`),
  saveNotes: (company: string, period: string, body: { expected_version: string | null; sections: NoteSection[] }) =>
    api<Notes>(`${root(company)}/statement-notes/${period}`, { method: 'POST', body: JSON.stringify(body) }),

  settings: (company: string) => api<Item<LedgerSettings>>(`${root(company)}/ledger-settings`).then((result) => result.item),
  setSolo: (company: string, body: { solo_override: boolean; expected_version: string; reason: string }) =>
    post<LedgerSettings>(`${root(company)}/ledger-settings`, body),
  setEmkm: (company: string, body: { emkm_from: string | null; expected_version: string; reason: string }) =>
    post<LedgerSettings>(`${root(company)}/ledger-settings/emkm`, body),
};

/** Path of a record's revision list. The history dialog pages it with `before`. */
export function historyPath(company: string, kind: 'accounts' | 'contacts' | 'periods' | 'ledger-settings' | 'journals' | 'statement-notes', id?: string) {
  return id === undefined ? `${root(company)}/${kind}/history` : `${root(company)}/${kind}/${encodeURIComponent(id)}/history`;
}

export function loadHistory(path: string, before: string | null) {
  const query = before === null ? '' : `&before=${encodeURIComponent(before)}`;
  return api<{ items: HistoryItem[]; next_before: string | null }>(`${path}?limit=20${query}`);
}
