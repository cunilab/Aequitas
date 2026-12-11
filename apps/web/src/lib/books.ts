import { api } from './api';

export type AccountKind = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
export type RecordStatus = 'active' | 'archived';
export type ContactKind = 'customer' | 'supplier' | 'both' | 'other';

export type Account = {
  id: string;
  code: string;
  name: string;
  kind: AccountKind;
  parent_id: string | null;
  control_subledger: 'none' | 'ar' | 'ap';
  status: RecordStatus;
  row_version: number;
};

export type Contact = {
  id: string;
  name: string;
  kind: ContactKind;
  address: string;
  email: string;
  status: RecordStatus;
  row_version: number;
};

export type Period = { id: string; year: number; month: number; status: 'open' | 'locked'; row_version: number };

export type LedgerSettings = { solo_override: boolean; fiscal_year_start_month: number; row_version: number };

export type HistoryItem = {
  version: number;
  action: string;
  snapshot: Record<string, unknown> | null;
  actor_id: string;
  actor_name: string | null;
  at: string;
  reason: string | null;
};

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

export const books = {
  accounts: (company: string, next: unknown) =>
    listPage<Account>(`${root(company)}/accounts`, '', next === null ? null : `after=${encodeURIComponent(String(next))}`),
  createAccount: (company: string, body: { code: string; name: string; kind: AccountKind; control?: 'none' | 'ar' | 'ap'; parent_id?: string }) =>
    post<Account>(`${root(company)}/accounts`, body),
  editAccount: (company: string, id: string, body: { code: string; name: string; expected_version: number; reason?: string }) =>
    post<Account>(`${root(company)}/accounts/${encodeURIComponent(id)}`, body),
  setAccountStatus: (company: string, id: string, action: 'archive' | 'reactivate', body: { expected_version: number; reason: string }) =>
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
  editContact: (company: string, id: string, body: { name: string; kind: ContactKind; address: string; email: string; expected_version: number; reason?: string }) =>
    post<Contact>(`${root(company)}/contacts/${encodeURIComponent(id)}`, body),
  setContactStatus: (company: string, id: string, action: 'archive' | 'reactivate', body: { expected_version: number; reason: string }) =>
    post<Contact>(`${root(company)}/contacts/${encodeURIComponent(id)}/${action}`, body),

  periods: (company: string, next: unknown) =>
    listPage<Period>(`${root(company)}/periods`, '', next === null ? null : `after=${encodeURIComponent(String(next))}`),
  createPeriod: (company: string, body: { year: number; month: number }) => post<Period>(`${root(company)}/periods`, body),
  setPeriodLock: (company: string, id: string, action: 'lock' | 'reopen', body: { expected_version: number; reason: string }) =>
    post<Period>(`${root(company)}/periods/${encodeURIComponent(id)}/${action}`, body),

  settings: (company: string) => api<Item<LedgerSettings>>(`${root(company)}/ledger-settings`).then((result) => result.item),
  setSolo: (company: string, body: { solo_override: boolean; expected_version: number; reason: string }) =>
    post<LedgerSettings>(`${root(company)}/ledger-settings`, body),
};

/** Path of a record's revision list. The history dialog pages it with `before`. */
export function historyPath(company: string, kind: 'accounts' | 'contacts' | 'periods' | 'ledger-settings', id?: string) {
  return id === undefined ? `${root(company)}/${kind}/history` : `${root(company)}/${kind}/${encodeURIComponent(id)}/history`;
}

export function loadHistory(path: string, before: number | null) {
  const query = before === null ? '' : `&before=${before}`;
  return api<{ items: HistoryItem[]; next_before: number | null }>(`${path}?limit=20${query}`);
}
