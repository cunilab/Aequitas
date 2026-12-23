'use client';

import Link from 'next/link';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Loading, LoadGate, LiveHistory } from '@/components/books-kit';
import { useDemo } from '@/components/demo-context';
import { Field, LinkButton, Notice, PageHeader } from '@/components/kit';
import { ApiError } from '@/lib/api';
import { books, historyPath, type LedgerSettings, type NoteSection, type Notes } from '@/lib/books';
import { addMonths, fiscalStart } from '@/lib/months';
import { errorText, useLoad } from '@/lib/use-load';
import { useFormat } from '@/i18n/format-hook';
import { Nav, PeriodForm, useMonths, type Range } from '../live';

const SECTIONS_MAX = 20;

/**
 * Warns before unsaved text is lost: closing or reloading, a link inside the app, Back and Forward.
 * shortcut: a company switch or signing out from a menu does not ask, add it when people lose text so.
 */
function useLeaveGuard(dirty: boolean, message: string) {
  useEffect(() => {
    if (!dirty) return;
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    // A link moves inside the app without unloading the page: ask before the router sees the click.
    const click = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.('a[href]');
      if (!link || link.getAttribute('href')?.startsWith('#') || link.getAttribute('target') === '_blank' || event.metaKey || event.ctrlKey || event.shiftKey) return;
      if (!window.confirm(message)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    // Back: ask before the router handles it. Staying goes forward again, unseen by the router.
    let returning = false;
    const back = (event: PopStateEvent) => {
      if (returning) {
        returning = false;
        event.stopImmediatePropagation();
      } else if (!window.confirm(message)) {
        event.stopImmediatePropagation();
        returning = true;
        window.history.go(1);
      }
    };
    window.addEventListener('beforeunload', unload);
    window.addEventListener('click', click, true);
    window.addEventListener('popstate', back, true);
    return () => {
      window.removeEventListener('beforeunload', unload);
      window.removeEventListener('click', click, true);
      window.removeEventListener('popstate', back, true);
    };
  }, [dirty, message]);
}

function usePeriodLabel() {
  const fmt = useFormat();
  return ({ from, to }: Range) => (from === to ? fmt.period(from) : `${fmt.period(from)} – ${fmt.period(to)}`);
}

/** The text to start from. An empty period offers a first section to write the company's details in. */
function useDraft(saved: Notes, writable: boolean) {
  const t = useTranslations();
  const start = () => (saved.row_version === null && writable ? [{ title: t('booksNotes.generalInformation'), body: '' }] : saved.sections);
  const [kept, setKept] = useState(() => ({ version: saved.row_version, sections: start() }));
  const [draft, setDraft] = useState(kept.sections);
  const replace = (next: Notes) => {
    setKept({ version: next.row_version, sections: next.sections });
    setDraft(next.sections);
  };
  return { draft, setDraft, version: kept.version, dirty: JSON.stringify(draft) !== JSON.stringify(kept.sections), replace };
}

function ReadOnly({ sections }: { sections: NoteSection[] }) {
  const t = useTranslations();
  if (sections.length === 0) return <p className="px-5 py-6 text-sm text-muted-foreground">{t('booksNotes.none')}</p>;
  return (
    <div className="divide-y">
      {sections.map((section, at) => (
        <section key={at} className="px-5 py-4">
          <h3 className="text-sm font-semibold break-words">{section.title}</h3>
          {/* A note is text: line breaks stay, markup shows as typed. */}
          <p className="mt-1.5 text-sm break-words whitespace-pre-wrap">{section.body}</p>
        </section>
      ))}
    </div>
  );
}

function Editor({ companyId, period, saved, onDirty, onSaved }: { companyId: string; period: string; saved: Notes; onDirty: (dirty: boolean) => void; onSaved: () => void }) {
  const t = useTranslations();
  const { draft, setDraft, version, dirty, replace } = useDraft(saved, true);
  const [pending, setPending] = useState(false);
  const [conflict, setConflict] = useState(false);
  const added = useRef(false);
  const list = useRef<HTMLDivElement>(null);

  // Gone from the screen, nothing here is left to lose.
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty]);
  // A new section takes the focus.
  useEffect(() => {
    if (added.current) list.current?.querySelector<HTMLInputElement>('fieldset:last-of-type input')?.focus();
    added.current = false;
  }, [draft.length]);

  const change = (at: number, part: Partial<NoteSection>) => setDraft(draft.map((section, i) => (i === at ? { ...section, ...part } : section)));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setPending(true);
    try {
      replace(await books.saveNotes(companyId, period, { expected_version: version, sections: draft }));
      setConflict(false);
      toast.success(t('booksNotes.saved'));
      // The header's history button appears after the first save.
      onSaved();
    } catch (error) {
      // Another save came first: keep what is typed here and offer theirs.
      if (error instanceof ApiError && error.code === 'conflict') setConflict(true);
      else toast.error(errorText(error), { id: errorText(error) });
    } finally {
      setPending(false);
    }
  };

  const loadNewer = async () => {
    if (!window.confirm(t('booksNotes.replaceWarning'))) return;
    try {
      replace(await books.notes(companyId, period));
      setConflict(false);
      onSaved();
    } catch (error) {
      toast.error(errorText(error), { id: errorText(error) });
    }
  };

  return (
    <form onSubmit={save}>
      {conflict && (
        <div role="alert" className="border-b px-5 py-3">
          <Notice tone="warning">
            <p>{t('booksNotes.conflict')}</p>
            <Button type="button" variant="outline" className="mt-2 h-9 px-3.5" onClick={loadNewer}>{t('booksNotes.loadNewer')}</Button>
          </Notice>
        </div>
      )}
      <div ref={list} className="divide-y">
        {draft.map((section, at) => (
          <fieldset key={at} className="space-y-3 px-5 py-4">
            <legend className="sr-only">{t('booksNotes.section', { number: at + 1 })}</legend>
            <Field label={t('booksNotes.title', { number: at + 1 })} htmlFor={`title-${at}`}>
              <Input id={`title-${at}`} required maxLength={120} value={section.title} onChange={(e) => change(at, { title: e.target.value })} className="h-9 bg-card" />
            </Field>
            <Field label={t('booksNotes.body', { number: at + 1 })} htmlFor={`body-${at}`}>
              <Textarea id={`body-${at}`} required maxLength={4000} rows={6} value={section.body} onChange={(e) => change(at, { body: e.target.value })} className="bg-card" />
            </Field>
            <Button type="button" variant="ghost" className="h-9 px-3" onClick={() => setDraft(draft.filter((_, i) => i !== at))}>
              {t('booksNotes.remove', { number: at + 1 })}
            </Button>
          </fieldset>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t px-5 py-4">
        <Button
          type="button"
          variant="outline"
          className="h-9 px-3.5"
          disabled={draft.length >= SECTIONS_MAX}
          onClick={() => {
            added.current = true;
            setDraft([...draft, { title: '', body: '' }]);
          }}
        >
          {t('booksNotes.add')}
        </Button>
        <Button type="submit" className="h-9 px-3.5" disabled={pending || !dirty}>{t('booksNotes.save')}</Button>
        <p role="status" className="text-sm text-muted-foreground">{dirty ? t('booksNotes.unsaved') : ''}</p>
        {draft.length >= SECTIONS_MAX && <p className="text-xs text-muted-foreground">{t('booksNotes.full', { count: SECTIONS_MAX })}</p>}
      </div>
    </form>
  );
}

function Document({ companyId, range, readView, settings, onDirty }: { companyId: string; range: Range; readView: boolean; settings: LedgerSettings; onDirty: (dirty: boolean) => void }) {
  const t = useTranslations();
  const fmt = useFormat();
  const { company, can } = useDemo();
  const label = usePeriodLabel();
  const period = `${range.from}_${range.to}`;
  const load = useLoad(companyId, (id) => books.notes(id, period));
  const since = settings.emkm_from;
  const covered = since !== null && `${range.from}-01` >= since;
  const draft = can('draft');
  const writable = draft.ok && covered && !readView;

  // The same number of months before, when they lie in one fiscal year.
  const months = (Number(range.to.slice(0, 4)) - Number(range.from.slice(0, 4))) * 12 + Number(range.to.slice(5)) - Number(range.from.slice(5)) + 1;
  const before = { from: addMonths(range.from, -months), to: addMonths(range.to, -months) };
  const beforeOpens = !readView && fiscalStart(before.from, settings.fiscal_year_start_month) === fiscalStart(before.to, settings.fiscal_year_start_month);

  return (
    <LoadGate load={load}>
      {(saved) => (
        <div className="space-y-4">
          {readView && <Notice tone="info">{t('booksNotes.readView')}</Notice>}
          {since === null && (
            <Notice tone="info">
              <p>{t('booksNotes.notRecorded')}</p>
              {can('settings').ok && <LinkButton href="/settings#sak-emkm" className="mt-2">{t('booksStatements.openSettings')}</LinkButton>}
            </Notice>
          )}
          {since !== null && !covered && <Notice tone="info">{t('booksNotes.notEffective', { date: fmt.date(since) })}</Notice>}
          {!draft.ok && <p className="text-sm text-muted-foreground">{t('booksNotes.readOnly')} {draft.reason}</p>}
          <article className="rounded-lg border bg-card">
            <header className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
              <div>
                <p className="text-sm text-muted-foreground">{company.name}</p>
                <h2 className="mt-0.5 text-lg font-semibold">{t('booksNotes.heading')}</h2>
                <p className="text-sm">{t('booksStatements.forPeriod', { period: label(range) })}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {since === null ? t('booksNotes.frameworkNone') : t('booksNotes.framework', { date: fmt.date(since) })}
                </p>
                <p className="text-xs text-muted-foreground">{t('booksNotes.basis')}</p>
              </div>
              {saved.row_version !== null && <LiveHistory path={historyPath(companyId, 'statement-notes', period)} record={label(range)} />}
            </header>
            {writable ? <Editor companyId={companyId} period={period} saved={saved} onDirty={onDirty} onSaved={load.reload} /> : <ReadOnly sections={saved.sections} />}
          </article>
          {beforeOpens && (
            <p className="text-sm">
              <Link href={`/reports/notes?${new URLSearchParams({ ...before, view: 'read' })}`} prefetch={false} className="text-primary hover:underline">
                {t('booksNotes.comparative', { period: label(before) })}
              </Link>
            </p>
          )}
        </div>
      )}
    </LoadGate>
  );
}

function NotesView({ companyId }: { companyId: string }) {
  const t = useTranslations();
  const { from, to, month, go } = useMonths();
  const readView = useSearchParams().get('view') === 'read';
  const settings = useLoad(companyId, (id) => books.settings(id));
  const [dirty, setDirty] = useState(false);
  useLeaveGuard(dirty, t('booksNotes.leaveWarning'));

  const show = (range: Range) => {
    // The same months again keep the text on screen, so there is nothing to ask.
    if (dirty && (range.from !== from || range.to !== to) && !window.confirm(t('booksNotes.leaveWarning'))) return;
    go(range);
  };

  return (
    <>
      <Nav query={`?${new URLSearchParams({ from, to })}`} />
      <PeriodForm from={from} to={to} month={month} startMonth={settings.data?.fiscal_year_start_month ?? null} onShow={show} />
      <LoadGate load={settings}>
        {(loaded) => <Document key={`${from} ${to} ${readView}`} companyId={companyId} range={{ from, to }} readView={readView} settings={loaded} onDirty={setDirty} />}
      </LoadGate>
    </>
  );
}

export function LiveNotes({ companyId }: { companyId: string }) {
  const t = useTranslations();
  return (
    <>
      <PageHeader title={t('booksStatements.reports')} description={t('booksNotes.intro')} />
      <Suspense fallback={<Loading />}>
        <NotesView companyId={companyId} />
      </Suspense>
    </>
  );
}
