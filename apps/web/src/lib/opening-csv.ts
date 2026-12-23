// The opening balance CSV, as pure functions with no runtime import, so scripts/check-opening-csv.mjs can
// run them under Node. Every cell is text: nothing in a file is evaluated or rendered as markup.
import type { Account, Contact } from './books';
import type { Row } from './journal-form';

export const CSV_MAX_BYTES = 256 * 1024;
/** One journal holds at most this many lines (the API's `too_many_lines`). */
export const LINES_MAX = 100;

const COLUMNS = ['kode_akun', 'nama_akun', 'debit', 'kredit', 'kontak', 'nomor_dokumen', 'tanggal_dokumen'] as const;
type Column = (typeof COLUMNS)[number];
const REQUIRED: Column[] = ['kode_akun', 'debit', 'kredit'];

/** The data cells of one row, trimmed. `row` is its number in a spreadsheet: the header is row 1. */
export type CsvRow = { row: number } & Record<Exclude<Column, 'nama_akun'>, string>;

export type FileProblem = {
  problem: 'too_large' | 'not_utf8' | 'unclosed_quote' | 'header' | 'column' | 'extra_cells' | 'no_rows' | 'too_many_rows';
  value?: string;
};

/** RFC 4180 records. Null when a quote is never closed. */
function records(text: string, separator: string): string[][] | null {
  const out: string[][] = [];
  let record: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === separator) {
      record.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      out.push([...record, cell]);
      record = [];
      cell = '';
    } else cell += char;
  }
  if (quoted) return null;
  if (cell !== '' || record.length) out.push([...record, cell]);
  return out;
}

/** `="..."`, how the template protects a code from Excel, is its text. */
const unwrap = (cell: string) => {
  const text = cell.trim();
  return /^=".*"$/s.test(text) ? text.slice(2, -1).replaceAll('""', '"').trim() : text;
};

export function readOpeningCsv(bytes: Uint8Array): { rows: CsvRow[] } | FileProblem {
  if (bytes.byteLength > CSV_MAX_BYTES) return { problem: 'too_large' };
  let text: string;
  try {
    // The decoder drops the byte order mark Excel writes.
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { problem: 'not_utf8' };
  }
  if (text.includes('\0')) return { problem: 'not_utf8' };

  // The separator is the one that splits the first line into the columns we know.
  const firstLine = text.slice(0, text.search(/[\r\n]|$/));
  let separator = '';
  let unknown: string | undefined;
  for (const candidate of [';', ',', '\t']) {
    const names = (records(firstLine, candidate)?.[0] ?? []).map((name) => unwrap(name).toLowerCase());
    if (!REQUIRED.every((name) => names.includes(name))) continue;
    separator = candidate;
    unknown = names.find((name, i) => name !== '' && (!(COLUMNS as readonly string[]).includes(name) || names.indexOf(name) !== i));
    break;
  }
  if (!separator) return { problem: 'header' };
  if (unknown !== undefined) return { problem: 'column', value: unknown };

  const all = records(text, separator);
  if (!all) return { problem: 'unclosed_quote' };
  const header = all[0].map((name) => unwrap(name).toLowerCase());
  const rows: CsvRow[] = [];
  for (let i = 1; i < all.length; i += 1) {
    const cells = all[i].map(unwrap);
    // A cell under no heading: the columns have shifted, so no row can be trusted.
    if (cells.some((cell, j) => cell !== '' && !header[j])) return { problem: 'extra_cells', value: String(i + 1) };
    const at = (name: Column) => {
      const j = header.indexOf(name);
      return j < 0 ? '' : (cells[j] ?? '');
    };
    const row = { row: i + 1, kode_akun: at('kode_akun'), debit: at('debit'), kredit: at('kredit'), kontak: at('kontak'), nomor_dokumen: at('nomor_dokumen'), tanggal_dokumen: at('tanggal_dokumen') };
    // A blank row, or a template row nobody filled in (only its code and name): not a line.
    if ([row.debit, row.kredit, row.kontak, row.nomor_dokumen, row.tanggal_dokumen].every((cell) => cell === '')) continue;
    rows.push(row);
  }
  if (rows.length === 0) return { problem: 'no_rows' };
  if (rows.length > LINES_MAX) return { problem: 'too_many_rows', value: String(rows.length) };
  return { rows };
}

const MAX_AMOUNT = 9223372036854775807n;

/** Rupiah as digits ("" is zero), or null when the text is not a whole amount. */
export function csvAmount(text: string): string | null {
  const value = text.trim();
  if (value === '' || value === '-') return '';
  const decimal = /([.,])00$/.exec(value);
  const whole = decimal ? value.slice(0, -3) : value;
  if (!/^\d+$/.test(whole)) {
    const grouped = /^[1-9]\d{0,2}([.,])\d{3}(\1\d{3})*$/.exec(whole);
    // "1.000.00" uses one mark for both: not an amount.
    if (!grouped || grouped[1] === decimal?.[1]) return null;
  }
  const amount = BigInt(whole.replace(/[.,]/g, ''));
  return amount > MAX_AMOUNT ? null : amount === 0n ? '' : String(amount);
}

const realDate = (year: number, month: number, day: number) => {
  const at = new Date(Date.UTC(year, month - 1, day));
  return year >= 1900 && at.getUTCFullYear() === year && at.getUTCMonth() === month - 1 && at.getUTCDate() === day;
};

/** `YYYY-MM-DD` from that form or day/month/year, or null. */
export function csvDate(text: string): string | null {
  const value = text.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  const parts = iso ? [iso[1], iso[2], iso[3]] : local ? [local[3], local[2], local[1]] : null;
  if (!parts) return null;
  const [year, month, day] = parts.map(Number);
  return realDate(year, month, day) ? `${parts[0]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` : null;
}

export type Field = 'account' | 'contact' | 'ref' | 'date' | 'debit' | 'credit';
/** `code` is the API's error code for the same rule, so one sentence serves both. */
export type LineProblem = { field: Field; code: string };

export const groupIds = (accounts: Account[]) => new Set(accounts.map((account) => account.parent_id));

/** Every rule the server repeats for one opening line, for each row. An empty `cutOff` skips the date comparison. */
export function lineProblems(rows: Row[], accounts: Account[], contacts: Contact[], cutOff: string): LineProblem[][] {
  const byId = new Map(accounts.map((account) => [account.id, account]));
  const archived = new Set(contacts.filter((contact) => contact.status !== 'active').map((contact) => contact.id));
  const groups = groupIds(accounts);
  const seen = new Set<string>();
  return rows.map((row) => {
    const found: LineProblem[] = [];
    const add = (field: Field, code: string) => found.push({ field, code });
    const account = row.account ? byId.get(row.account) : undefined;
    if (!account) add('account', 'invalid_account');
    else if (account.status !== 'active') add('account', 'account_inactive');
    else if (groups.has(account.id)) add('account', 'account_is_group');

    const sides = [row.debit.trim(), row.credit.trim()];
    const bad = sides.map((side) => !/^\d*$/.test(side) || BigInt(side || '0') > MAX_AMOUNT);
    if (bad[0]) add('debit', 'invalid_amount');
    if (bad[1]) add('credit', 'invalid_amount');
    if (!bad[0] && !bad[1] && /[1-9]/.test(sides[0]) === /[1-9]/.test(sides[1])) add('debit', 'line_one_side');
    if (!account) return found;

    const ref = row.documentRef.trim();
    const control = account.control_subledger !== 'none';
    if (control) {
      if (!row.contact) add('contact', 'contact_required');
      else if (archived.has(row.contact)) add('contact', 'contact_inactive');
      if (!ref) add('ref', 'document_required');
      else if (ref.length > 60) add('ref', 'invalid_document');
      if (!row.documentDate) add('date', 'document_required');
      else if (!csvDate(row.documentDate)) add('date', 'invalid_document');
      else if (cutOff && row.documentDate > cutOff) add('date', 'document_after_cutoff');
    } else if (row.contact || ref || row.documentDate) add('contact', 'document_not_allowed');

    // An account once, and a document of a contact once.
    const key = JSON.stringify(control ? [account.id, row.contact, ref] : [account.id]);
    if (control ? row.contact && ref : true) {
      if (seen.has(key)) add(control ? 'ref' : 'account', control ? 'document_duplicate' : 'account_duplicate');
      seen.add(key);
    }
    return found;
  });
}

/** `value` is the cell the sentence quotes, when it quotes one. */
export type RowProblem = { row: number; code: string; value?: string };
export type MissingContact = {
  key: string;
  name: string;
  kind: 'customer' | 'supplier' | 'both';
  /** Existing contacts, or other new names of the file, that look like this one. */
  similar: Array<{ name: string; archived: boolean }>;
};

const exactKey = (name: string) => name.trim().toLowerCase();
/** Without case, spaces, punctuation and PT or CV: two spellings of one business give one key. */
export const looseKey = (name: string) => name.toLowerCase().replace(/\b(p\.?\s?t|c\.?\s?v)\b\.?/g, ' ').replace(/[^\p{L}\p{N}]/gu, '');

/** Whether any row names a contact: only then are the contacts needed. */
export const usesContacts = (rows: CsvRow[]) => rows.some((row) => row.kontak !== '');

/** All row problems at once. `lines` is meant for the grid only when `problems` is empty. */
export function checkOpeningRows(rows: CsvRow[], { accounts, contacts, cutOff }: { accounts: Account[]; contacts: Contact[]; cutOff: string }) {
  const byCode = new Map(accounts.map((account) => [account.code, account]));
  const byName = new Map<string, Contact[]>();
  for (const contact of contacts) {
    if (contact.status !== 'active') continue;
    const key = exactKey(contact.name);
    byName.set(key, [...(byName.get(key) ?? []), contact]);
  }
  const problems: RowProblem[] = [];
  const missing = new Map<string, MissingContact>();
  // Rows that already have a sentence about one field do not get the general one for it too.
  const said = new Set<string>();

  const lines = rows.map((cells, i): Row => {
    const say = (field: Field, code: string, value?: string) => {
      said.add(`${i} ${field}`);
      problems.push({ row: cells.row, code, value });
    };
    const account = byCode.get(cells.kode_akun);
    // Excel reads 3-2010 as March 2010 and saves "Mar-10".
    if (!account) say('account', /^([a-z]{3}-\d{2}|\d{1,2}-[a-z]{3})$/i.test(cells.kode_akun) ? 'excel_date_code' : 'unknown_code', cells.kode_akun);

    const amount = (field: 'debit' | 'credit', text: string) => {
      const value = csvAmount(text);
      if (value !== null) return value;
      say(field, /\de[+-]?\d/i.test(text) ? 'excel_number' : 'bad_amount', text);
      return '';
    };
    const debit = amount('debit', cells.debit);
    const credit = amount('credit', cells.kredit);
    if (said.has(`${i} credit`)) said.add(`${i} debit`);

    let contact: string | null = null;
    if (cells.kontak) {
      const key = exactKey(cells.kontak);
      const matches = byName.get(key) ?? [];
      contact = matches.length === 1 ? matches[0].id : `name:${key}`;
      if (account && account.control_subledger !== 'none') {
        if (matches.length > 1) say('contact', 'contact_ambiguous', cells.kontak);
        if (matches.length === 0) {
          say('contact', 'contact_unknown', cells.kontak);
          const kind = account.control_subledger === 'ar' ? 'customer' : 'supplier';
          const before = missing.get(key);
          if (!before) missing.set(key, { key, name: cells.kontak, kind, similar: [] });
          else if (before.kind !== kind) before.kind = 'both';
        }
      }
    }

    let documentDate = '';
    if (cells.tanggal_dokumen) {
      documentDate = csvDate(cells.tanggal_dokumen) ?? cells.tanggal_dokumen;
      if (!csvDate(cells.tanggal_dokumen)) say('date', 'bad_date', cells.tanggal_dokumen);
    }
    return { account: account?.id ?? null, contact, memo: '', debit, credit, documentRef: cells.nomor_dokumen, documentDate };
  });

  lineProblems(lines, accounts, contacts, cutOff).forEach((found, i) => {
    for (const { field, code } of found) {
      // Without an account nothing else about the row can be judged, and its code is already named.
      if (said.has(`${i} ${field}`)) continue;
      problems.push({ row: rows[i].row, code });
    }
  });
  problems.sort((a, b) => a.row - b.row);

  for (const entry of missing.values()) {
    const loose = looseKey(entry.name);
    if (!loose) continue;
    entry.similar = [
      ...contacts.filter((contact) => looseKey(contact.name) === loose).map((contact) => ({ name: contact.name, archived: contact.status !== 'active' })),
      ...[...missing.values()].filter((other) => other !== entry && looseKey(other.name) === loose).map((other) => ({ name: other.name, archived: false })),
    ];
  }
  return { problems, lines, missing: [...missing.values()] };
}

/** A template of the company's own accounts that takes amounts: active and without child accounts. */
export function openingTemplate(accounts: Account[], separator: ',' | ';') {
  const groups = groupIds(accounts);
  const quote = (cell: string) => (/["\r\n\t,;]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell);
  const rows = accounts
    .filter((account) => account.status === 'active' && !groups.has(account.id))
    .sort((a, b) => a.code.localeCompare(b.code))
    // `="3-2010"` keeps Excel from reading a code as a date; a leading apostrophe keeps a name from being a formula.
    .map((account) => [`="${account.code}"`, /^[=+\-@]/.test(account.name) ? `'${account.name}` : account.name, '', '', '', '', ''].map(quote).join(separator));
  // The mark tells Excel the file is UTF-8.
  return `\uFEFF${[COLUMNS.join(separator), ...rows].join('\r\n')}\r\n`;
}
