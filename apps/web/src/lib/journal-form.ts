import type { JournalLine, JournalLineInput } from './books';

/** One line of the draft form. Everything a saved line holds is kept, so saving never drops a field the screen does not show. */
export type Row = { account: string | null; contact: string | null; memo: string; debit: string; credit: string; documentRef: string; documentDate: string };

export const blankRow = (): Row => ({ account: null, contact: null, memo: '', debit: '', credit: '', documentRef: '', documentDate: '' });

/** Form rows from a saved journal's lines: the contact and the line memo ride along; a zero side is an empty box. */
export function rowsOf(lines: JournalLine[] | undefined): Row[] {
  return lines?.map((line) => ({
    account: line.account_id,
    contact: line.contact_id,
    memo: line.memo,
    debit: line.debit === '0' ? '' : line.debit,
    credit: line.credit === '0' ? '' : line.credit,
    documentRef: line.document_ref ?? '',
    documentDate: line.document_date ?? '',
  })) ?? [blankRow(), blankRow()];
}

/** The API's lines from form rows and their parsed amounts (`parseAmount` of each side, null for an invalid one). */
export function linesOf(rows: Row[], amounts: Array<{ debit: bigint | null; credit: bigint | null }>): JournalLineInput[] {
  return rows.map((row, i) => ({
    account_id: row.account ?? '',
    ...(row.contact ? { contact_id: row.contact } : {}),
    debit: String(amounts[i].debit ?? 0n),
    credit: String(amounts[i].credit ?? 0n),
    memo: row.memo.trim(),
    ...(row.documentRef.trim() ? { document_ref: row.documentRef.trim() } : {}),
    ...(row.documentDate ? { document_date: row.documentDate } : {}),
  }));
}

/** The header fields of a request. An empty document date is left out, which clears it on a save. */
export function headerOf(date: string, documentDate: string, memo: string) {
  return { entry_date: date, ...(documentDate ? { document_date: documentDate } : {}), memo: memo.trim() };
}

/**
 * The key of one write attempt. A retry of the same body (a lost answer, a second click) keeps its key, so the
 * server answers the first result again; a changed body gets a new key, so it is a new write.
 */
export function attemptKey(slot: { current: { body: string; key: string } | null }, body: unknown, make: () => string) {
  const text = JSON.stringify(body);
  if (slot.current?.body !== text) slot.current = { body: text, key: make() };
  return slot.current.key;
}
