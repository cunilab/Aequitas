'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useDemo } from '@/components/demo-context';
import { GuardedButton, Panel } from '@/components/kit';
import { apiErrorText } from '@/lib/api-errors';
import { books, type Account, type Contact } from '@/lib/books';
import type { Row } from '@/lib/journal-form';
import { checkOpeningRows, CSV_MAX_BYTES, openingTemplate, readOpeningCsv, type CsvRow, type FileProblem, type MissingContact, type RowProblem } from '@/lib/opening-csv';
import { errorText } from '@/lib/use-load';

const FILE = {
  too_large: 'booksOpening.fileTooLarge',
  not_utf8: 'booksOpening.fileNotUtf8',
  unclosed_quote: 'booksOpening.fileUnclosedQuote',
  header: 'booksOpening.fileHeader',
  column: 'booksOpening.fileColumn',
  extra_cells: 'booksOpening.fileExtraCells',
  no_rows: 'booksOpening.fileNoRows',
  too_many_rows: 'booksOpening.fileTooManyRows',
} as const;

// The sentences only a file needs. Every other code is the API's own, in errors.json.
const CELL = {
  unknown_code: 'booksOpening.unknownCode',
  excel_date_code: 'booksOpening.excelDateCode',
  excel_number: 'booksOpening.excelNumber',
  bad_amount: 'booksOpening.badAmount',
  contact_unknown: 'booksOpening.contactUnknown',
  contact_ambiguous: 'booksOpening.contactAmbiguous',
  bad_date: 'booksOpening.badDate',
} as const;

const KIND = { customer: 'books.kindCustomer', supplier: 'books.kindSupplier', both: 'books.kindBoth' } as const;

type Outcome =
  | { file: string; problem: FileProblem }
  | { file: string; rows: CsvRow[]; problems: RowProblem[]; missing: MissingContact[]; loaded?: number };

export function CsvImport({ companyId, accounts, contacts, cutOff, onContacts, onFill }: {
  companyId: string;
  accounts: Account[];
  contacts: Contact[];
  cutOff: string;
  onContacts: (contacts: Contact[]) => void;
  onFill: (rows: Row[]) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const { can } = useDemo();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const report = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  // A refused file takes the focus to its first problem.
  useEffect(() => {
    if (outcome && ('problem' in outcome || outcome.problems.length > 0)) report.current?.focus();
  }, [outcome]);

  const check = (file: string, rows: CsvRow[], known: Contact[]) => {
    const { problems, missing, lines } = checkOpeningRows(rows, { accounts, contacts: known, cutOff });
    if (problems.length === 0) onFill(lines);
    setOutcome({ file, rows, problems, missing, loaded: problems.length === 0 ? lines.length : undefined });
  };

  const choose = async (file: File) => {
    setTicked({});
    setFailed({});
    // Too large is refused before the file is read into memory.
    if (file.size > CSV_MAX_BYTES) return setOutcome({ file: file.name, problem: { problem: 'too_large' } });
    const read = readOpeningCsv(new Uint8Array(await file.arrayBuffer()));
    if ('problem' in read) setOutcome({ file: file.name, problem: read });
    else check(file.name, read.rows, contacts);
  };

  const selected = (entry: MissingContact) => ticked[entry.key] ?? (entry.similar.length === 0 && entry.kind !== 'both');

  const create = async (file: string, rows: CsvRow[]) => {
    setBusy(true);
    setFailed({});
    try {
      // Read again first: a contact saved by an attempt whose answer was lost is not created twice.
      let known = await books.allContacts(companyId);
      const wanted = checkOpeningRows(rows, { accounts, contacts: known, cutOff }).missing.filter(selected);
      const errors: Record<string, string> = {};
      for (const entry of wanted) {
        try {
          known = [...known, await books.createContact(companyId, { name: entry.name, kind: entry.kind, address: '', email: '' })];
        } catch (error) {
          errors[entry.key] = errorText(error);
        }
      }
      setFailed(errors);
      onContacts(known);
      check(file, rows, known);
    } catch (error) {
      toast.error(errorText(error));
    }
    setBusy(false);
  };

  const download = () => {
    // Excel splits a file on the list separator of its region: a semicolon where the comma is the decimal mark.
    const url = URL.createObjectURL(new Blob([openingTemplate(accounts, locale === 'en' ? ',' : ';')], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'saldo-awal.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const sentence = ({ code, value }: RowProblem) => (code in CELL ? t(CELL[code as keyof typeof CELL], { value: value ?? '' }) : apiErrorText(code));
  const failures = Object.keys(failed).length;

  return (
    <Panel title={t('booksOpening.importTitle')} description={t('booksOpening.importHint')}>
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="outline" className="h-9 px-3.5" onClick={download}>
          <Download /> {t('booksOpening.template')}
        </Button>
        {/* The browser words its own file button in its own language, so ours opens the hidden input. */}
        <Button type="button" variant="outline" className="h-9 px-3.5" disabled={!cutOff || busy} aria-describedby={cutOff ? undefined : 'csv-date-first'} onClick={() => picker.current?.click()}>
          <Upload /> {t('booksOpening.chooseFile')}
        </Button>
        <input
          ref={picker}
          type="file"
          hidden
          accept=".csv,text/csv,text/plain"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // The same file can be chosen again after it is fixed.
            e.target.value = '';
            if (file) void choose(file).catch((error: unknown) => toast.error(errorText(error)));
          }}
        />
      </div>
      {!cutOff && <p id="csv-date-first" className="mt-2 text-xs text-muted-foreground">{t('booksOpening.dateFirst')}</p>}

      <div role="status">
        {outcome && !('problem' in outcome) && outcome.loaded !== undefined && (
          <p className="mt-3 text-sm">{t('booksOpening.loaded', { count: outcome.loaded, file: outcome.file })}</p>
        )}
      </div>

      {outcome && ('problem' in outcome || outcome.problems.length > 0) && (
        <div ref={report} tabIndex={-1} role="alert" className="mt-3 rounded-lg border border-destructive/30 bg-danger-soft px-4 py-3 text-sm text-destructive">
          <p className="font-medium">{t('booksOpening.fileRefused', { file: outcome.file })}</p>
          {'problem' in outcome ? (
            <p className="mt-1">{t(FILE[outcome.problem.problem], { value: outcome.problem.value ?? '' })}</p>
          ) : (
            <ul className="mt-1 max-h-72 space-y-1 overflow-y-auto break-words">
              {outcome.problems.map((problem, i) => (
                <li key={i}>{t('booksOpening.rowProblem', { row: problem.row, message: sentence(problem) })}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {outcome && !('problem' in outcome) && outcome.missing.length > 0 && (
        <fieldset className="mt-4 rounded-lg border px-4 py-3">
          <legend className="px-1 text-sm font-semibold">{t('booksOpening.missingTitle')}</legend>
          <p className="text-xs text-muted-foreground">{t('booksOpening.missingHint')}</p>
          {failures > 0 && <p role="alert" className="mt-2 text-sm text-destructive">{t('booksOpening.someNotCreated', { count: failures })}</p>}
          <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto">
            {outcome.missing.map((entry, i) => (
              <li key={entry.key}>
                <label htmlFor={`missing-${i}`} className="flex items-start gap-2.5 text-sm">
                  <Checkbox id={`missing-${i}`} className="mt-0.5" checked={selected(entry)} onCheckedChange={(on) => setTicked({ ...ticked, [entry.key]: on === true })} />
                  <span className="min-w-0 break-words">
                    <span className="font-medium">{entry.name}</span>
                    <span className="ml-2 text-xs text-muted-foreground">{t(KIND[entry.kind])}</span>
                    {entry.similar.map((other) => (
                      <span key={`${other.name} ${other.archived}`} className="block text-xs text-warning">
                        {other.archived ? t('booksOpening.similarArchived', { name: other.name }) : t('booksOpening.similar', { name: other.name })}
                      </span>
                    ))}
                    {entry.kind === 'both' && <span className="block text-xs text-warning">{t('booksOpening.oneParty')}</span>}
                    {failed[entry.key] && <span className="block text-xs text-destructive">{t('booksOpening.createFailed', { message: failed[entry.key] })}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-3">
            <GuardedButton
              allowed={busy ? { ok: false, reason: t('books.loading') } : !can('draft').ok ? can('draft') : { ok: outcome.missing.some(selected) }}
              onClick={() => void create(outcome.file, outcome.rows)}
            >
              {t('booksOpening.createContacts', { count: outcome.missing.filter(selected).length })}
            </GuardedButton>
          </div>
        </fieldset>
      )}
    </Panel>
  );
}
