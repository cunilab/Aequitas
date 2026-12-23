'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Undo2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ConfirmAction } from '@/components/confirm';
import { LiveHistory, LoadGate, LoadMore, useSave } from '@/components/books-kit';
import { useDemo } from '@/components/demo-context';
import { EmptyState, Facts, LinkButton, Notice, PageHeader, Panel, Pill, Segmented } from '@/components/kit';
import { useSession } from '@/components/session-context';
import { books, historyPath, type Journal, type JournalStatus } from '@/lib/books';
import { attemptKey } from '@/lib/journal-form';
import { rupiah, sumAmounts } from '@/lib/money';
import { useLoad, usePaged } from '@/lib/use-load';
import { useFormat } from '@/i18n/format-hook';
import { today } from './draft-form';

const STATUSES: JournalStatus[] = ['posted', 'draft', 'discarded'];

function StatusPill({ status }: { status: JournalStatus }) {
  const t = useTranslations();
  if (status === 'posted') return <Pill tone="accent">{t('kit.posted')}</Pill>;
  if (status === 'draft') return <Pill tone="warning">{t('kit.draft')}</Pill>;
  return <Pill tone="muted">{t('books.valueDiscarded')}</Pill>;
}

/** The label a person reads: the number once posted, "Draft" before. */
function useLabel() {
  const t = useTranslations();
  return (journal: Pick<Journal, 'number' | 'status'>) =>
    journal.number ?? (journal.status === 'discarded' ? t('books.valueDiscarded') : t('kit.draft'));
}

export function LiveJournalList({ companyId }: { companyId: string }) {
  const t = useTranslations();
  const fmt = useFormat();
  const label = useLabel();
  const { can } = useDemo();
  const [status, setStatus] = useState<JournalStatus>('posted');
  // The status filter rides in the paged hook's `search` slot, so a change reads "loading" and never mixes lists.
  const load = usePaged(companyId, status, books.journals);

  return (
    <>
      <PageHeader
        title={t('journal.journal')}
        description={t('booksJournal.listIntro')}
        actions={can('draft').ok ? <LinkButton href="/journal/new">{t('journal.newJournal')}</LinkButton> : undefined}
      />
      <div className="mb-4">
        <Segmented
          label={t('journal.filterByStatus')}
          value={status}
          onChange={setStatus}
          options={STATUSES.map((id) => ({ id, label: id === 'posted' ? t('docViews.posted') : id === 'draft' ? t('docViews.draft') : t('books.valueDiscarded') }))}
        />
      </div>
      <LoadGate load={load}>
        {({ items, next, busy, moreError }) => (
          <>
            <div className="rounded-lg border bg-card">
              {items.length === 0 ? (
                <EmptyState title={t('booksJournal.empty')} action={can('draft').ok ? <LinkButton href="/journal/new">{t('journal.newJournal')}</LinkButton> : undefined}>
                  {t('booksJournal.emptyHint')}
                </EmptyState>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">{t('journal.number')}</TableHead>
                      <TableHead>{t('journal.date')}</TableHead>
                      <TableHead>{t('journal.memo')}</TableHead>
                      <TableHead>{t('booksJournal.author')}</TableHead>
                      <TableHead className="pr-5 text-right">{t('journal.amountRp')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((journal) => (
                      <TableRow key={journal.id}>
                        <TableCell className="num pl-5">
                          <Link prefetch={false} href={`/journal/${journal.id}`} className="text-primary hover:underline">{label(journal)}</Link>
                        </TableCell>
                        <TableCell className="num">{fmt.date(journal.entry_date)}</TableCell>
                        <TableCell className="max-w-[28ch] truncate">
                          {journal.memo || '—'}
                          {journal.source_type === 'reversal' && <span className="ml-2 text-xs text-muted-foreground">{t('audit.reversal')}</span>}
                          {journal.source_type === 'opening' && <span className="ml-2 text-xs text-muted-foreground">{t('booksOpening.source')}</span>}
                          {journal.self_posted && <Pill tone="warning" className="ml-2">{t('booksJournal.selfApproved')}</Pill>}
                        </TableCell>
                        <TableCell>{journal.drafted_by_name ?? '—'}</TableCell>
                        <TableCell className="num pr-5 text-right">{rupiah(journal.total ?? '0')}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
            <LoadMore next={next} busy={busy} error={moreError} onMore={load.more} />
          </>
        )}
      </LoadGate>
    </>
  );
}

export function LiveJournalDetail({ companyId, id }: { companyId: string; id: string }) {
  const t = useTranslations();
  const fmt = useFormat();
  const label = useLabel();
  const router = useRouter();
  const { can } = useDemo();
  const { state } = useSession();
  const me = state.status === 'live' ? state.session.identity.id : null;
  const load = useLoad(companyId, async (company) => ({ journal: await books.journal(company, id), settings: await books.settings(company) }));
  const save = useSave(load.reload);
  // One key per request body: a double click or a retry after a lost answer is the same write, not a second number.
  const postKey = useRef<{ body: string; key: string } | null>(null);
  const discardKey = useRef<{ body: string; key: string } | null>(null);
  const reverseKey = useRef<{ body: string; key: string } | null>(null);

  return (
    <LoadGate load={load}>
      {({ journal, settings }) => {
        const mine = journal.drafted_by === me;
        const solo = settings.solo_override;
        const lines = journal.lines ?? [];
        const draftAllowed = can('draft');
        const editAllowed = !draftAllowed.ok ? draftAllowed : mine ? { ok: true } : { ok: false, reason: t('booksJournal.onlyAuthorChanges', { author: journal.drafted_by_name ?? '—' }) };
        const postRole = can('post');
        // The server decides; this says why a button is off before it is pressed.
        const postAllowed = !postRole.ok ? postRole : mine && !solo ? { ok: false, reason: t('booksJournal.makerChecker') } : mine && !draftAllowed.ok ? draftAllowed : { ok: true };
        const reverseAllowed = !draftAllowed.ok ? draftAllowed
          : journal.reversal_id ? { ok: false, reason: t('journalIdEntryDetail.reverse.alreadyReversed', { reversedById: journal.reversal_number ?? t('kit.draft') }) }
          : journal.source_type === 'reversal' ? { ok: false, reason: t('journalIdEntryDetail.reverse.cannotReverseAgain') }
          : { ok: true };
        const debit = sumAmounts(lines.map((line) => line.debit));
        const credit = sumAmounts(lines.map((line) => line.credit));
        const name = label(journal);
        return (
          <>
            <PageHeader
              back={{ href: '/journal', label: t('appShell.navJournal') }}
              title={name}
              description={journal.memo}
              actions={
                <>
                  <LiveHistory path={historyPath(companyId, 'journals', journal.id)} record={t('journalIdEntryDetail.journalEntryEntryid', { entryId: name })} />
                  <StatusPill status={journal.status} />
                </>
              }
            />
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
              <div className="space-y-6">
                <Panel>
                  <Facts
                    items={[
                      { label: t('journalIdEntryDetail.entryDate'), value: <span className="num">{fmt.date(journal.entry_date)}</span> },
                      ...(journal.document_date ? [{ label: t('booksJournal.documentDate'), value: <span className="num">{fmt.date(journal.document_date)}</span> }] : []),
                      { label: t('journal.source'), value: journal.source_type === 'reversal' ? t('audit.reversal') : journal.source_type === 'opening' ? t('booksOpening.source') : t('journalNew.generalJournal') },
                      ...(journal.reversal_of_entry_id ? [{ label: t('journalIdEntryDetail.reverseAnEntry'), value: <Link className="text-primary hover:underline" href={`/journal/${journal.reversal_of_entry_id}`}>{t('booksJournal.original')}</Link> }] : []),
                      ...(journal.reversal_id ? [{ label: t('journalIdEntryDetail.reversedBy'), value: <Link className="num text-primary hover:underline" href={`/journal/${journal.reversal_id}`}>{journal.reversal_number ?? t('kit.draft')}</Link> }] : []),
                    ]}
                  />
                </Panel>
                <Panel title={t('journalIdEntryDetail.journalLines')} flush>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="pl-5">{t('journalNew.account')}</TableHead>
                        <TableHead className="text-right">{t('journalNew.debitRp')}</TableHead>
                        <TableHead className="pr-5 text-right">{t('journalNew.creditRp')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {lines.map((line) => (
                        <TableRow key={line.line_no}>
                          <TableCell className="pl-5"><span className="num mr-2 text-muted-foreground">{line.account_code}</span>{line.account_name}
                            {(line.contact_name || line.document_ref) && (
                              <span className="block text-xs text-muted-foreground">
                                {[line.contact_name, line.document_ref && line.document_date && t('booksOpening.lineDocument', { ref: line.document_ref, date: fmt.date(line.document_date) })].filter(Boolean).join(' · ')}
                              </span>
                            )}
                            {line.memo && <span className="block text-xs text-muted-foreground">{line.memo}</span>}
                          </TableCell>
                          <TableCell className="num text-right">{line.debit === '0' ? '' : rupiah(line.debit)}</TableCell>
                          <TableCell className="num pr-5 text-right">{line.credit === '0' ? '' : rupiah(line.credit)}</TableCell>
                        </TableRow>
                      ))}
                      <TableRow className="font-semibold">
                        <TableCell className="pl-5">{t('booksJournal.total')}</TableCell>
                        <TableCell className="num text-right">{rupiah(debit)}</TableCell>
                        <TableCell className="num pr-5 text-right">{rupiah(credit)}</TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </Panel>
              </div>

              <aside className="space-y-6">
                <Panel title={journal.status === 'draft' ? t('journalIdEntryDetail.action') : journal.status === 'posted' ? t('journalIdEntryDetail.correction') : t('booksJournal.discardedTitle')}>
                  {journal.status === 'draft' ? (
                    <div className="space-y-4">
                      <p className="text-sm text-muted-foreground">{t('journalIdEntryDetail.postingPutsEntryGeneralLedger')}</p>
                      {mine && solo && <Notice tone="warning">{t('booksJournal.selfApprovalNotice')}</Notice>}
                      <ConfirmAction
                        allowed={postAllowed}
                        label={t('journalIdEntryDetail.post.button')}
                        title={t('booksJournal.postTitle')}
                        description={t('booksJournal.postDescription')}
                        confirmLabel={t('dashboard.post')}
                        onConfirm={() => {
                          const body = { expected_version: journal.row_version };
                          const idempotency_key = attemptKey(postKey, body, () => crypto.randomUUID());
                          void save(() => books.postJournal(companyId, journal.id, { ...body, idempotency_key }), t('booksJournal.posted'));
                        }}
                      />
                      <LinkButton href={`/journal/${journal.id}/edit`} variant="outline" className={editAllowed.ok ? undefined : 'pointer-events-none opacity-50'}>{t('booksJournal.edit')}</LinkButton>
                      {!editAllowed.ok && <p className="text-xs text-muted-foreground">{editAllowed.reason}</p>}
                      <ConfirmAction
                        variant="outline"
                        allowed={editAllowed}
                        label={t('journalIdEntryDetail.discard.button')}
                        title={t('journalIdEntryDetail.discard.confirmTitle')}
                        description={t('journalIdEntryDetail.theDraftDiscardedLeavesLists')}
                        confirmLabel={t('journalIdEntryDetail.discard.button')}
                        needReason
                        onConfirm={(reason) => {
                          const body = { expected_version: journal.row_version, reason };
                          const idempotency_key = attemptKey(discardKey, body, () => crypto.randomUUID());
                          void save(() => books.discardJournal(companyId, journal.id, { ...body, idempotency_key }), t('booksJournal.discarded')).then((ok) => {
                            if (ok) router.push('/journal');
                          });
                        }}
                      />
                    </div>
                  ) : journal.status === 'posted' ? (
                    <div className="space-y-4">
                      <p className="text-sm text-muted-foreground">{t('journalIdEntryDetail.aPostedEntryPermanentCorrect')}</p>
                      <ConfirmAction
                        variant="outline"
                        allowed={reverseAllowed}
                        label={<><Undo2 /> {t('journalIdEntryDetail.reverse.button')}</>}
                        title={t('journalIdEntryDetail.reverse.confirmTitle', { entryId: name })}
                        description={journal.source_type === 'opening' ? `${t('booksJournal.reverseDescription')} ${t('booksOpening.reverseSameDate')}` : t('booksJournal.reverseDescription')}
                        confirmLabel={t('journalIdEntryDetail.reverse.confirmLabel')}
                        onConfirm={() => {
                          let created = '';
                          // An opening set is reversed on its cut-off date, so the pair nets to zero on every day.
                          const body = { entry_date: journal.source_type === 'opening' ? journal.entry_date : today() };
                          const idempotency_key = attemptKey(reverseKey, body, () => crypto.randomUUID());
                          void save(async () => { created = (await books.reverseJournal(companyId, journal.id, { ...body, idempotency_key })).id; }, t('booksJournal.reverseDraftCreated')).then((ok) => {
                            if (ok) router.push(`/journal/${created}`);
                          });
                        }}
                      />
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">{t('booksJournal.discardedHint')}</p>
                  )}
                </Panel>

                <Panel title={t('journalIdEntryDetail.timeline')}>
                  <ol className="space-y-4 text-sm">
                    <li>
                      <div className="font-medium">{t('journalIdEntryDetail.preparedBy')} {journal.drafted_by_name ?? '—'}</div>
                      <div className="num text-xs text-muted-foreground">{fmt.signInAt(journal.drafted_at)}</div>
                    </li>
                    {journal.posted_by && journal.posted_at && (
                      <li>
                        <div className="font-medium">{t('journalIdEntryDetail.postedBy')} {journal.posted_by_name ?? '—'}</div>
                        <div className="num text-xs text-muted-foreground">{fmt.signInAt(journal.posted_at)}</div>
                        {journal.self_posted && <Pill tone="warning" className="mt-1">{t('booksJournal.selfApproved')}</Pill>}
                      </li>
                    )}
                  </ol>
                </Panel>
              </aside>
            </div>
          </>
        );
      }}
    </LoadGate>
  );
}
