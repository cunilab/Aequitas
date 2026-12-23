'use client';

import Link from 'next/link';
import { useRef } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Undo2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ConfirmAction } from '@/components/confirm';
import { LoadGate, useSave } from '@/components/books-kit';
import { useDemo } from '@/components/demo-context';
import { EmptyState, Facts, LinkButton, Notice, Panel } from '@/components/kit';
import { books, type Journal } from '@/lib/books';
import { attemptKey } from '@/lib/journal-form';
import { rupiah } from '@/lib/money';
import { useLoad } from '@/lib/use-load';
import { useFormat } from '@/i18n/format-hook';
import { Header } from '../live';

function useFacts() {
  const t = useTranslations();
  const fmt = useFormat();
  return (set: Journal) => [
    { label: t('booksOpening.cutOff'), value: <span className="num">{fmt.date(set.entry_date)}</span> },
    { label: t('journal.number'), value: <span className="num">{set.number ?? t('kit.draft')}</span> },
    { label: t('booksOpening.totalEach'), value: <span className="num">{rupiah(set.total ?? '0')}</span> },
    { label: t('booksOpening.lineCount'), value: <span className="num">{set.line_count}</span> },
  ];
}

export function LiveOpenings({ companyId }: { companyId: string }) {
  const t = useTranslations();
  const fmt = useFormat();
  const router = useRouter();
  const facts = useFacts();
  const { can } = useDemo();
  const load = useLoad(companyId, books.openings);
  const save = useSave(load.reload);
  const reverseKey = useRef<{ body: string; key: string } | null>(null);
  const draftAllowed = can('draft');

  const reverse = (set: Journal) => {
    let created = '';
    // The reversal carries the cut-off date, so the pair nets to zero on every day.
    const body = { entry_date: set.entry_date };
    const idempotency_key = attemptKey(reverseKey, { id: set.id, ...body }, () => crypto.randomUUID());
    void save(async () => { created = (await books.reverseJournal(companyId, set.id, { ...body, idempotency_key })).id; }, t('booksJournal.reverseDraftCreated')).then((ok) => {
      if (ok) router.push(`/journal/${created}`);
    });
  };

  return (
    <>
      <Header intro={t('booksOpening.intro')} />
      <LoadGate load={load}>
        {({ items, active_id, first_entry_date }) => {
          const active = items.find((item) => item.id === active_id);
          const drafts = items.filter((item) => item.status === 'draft');
          const reversed = !active && items.some((item) => item.status === 'posted' && item.reversal_status === 'posted');
          const start = draftAllowed.ok && (
            <LinkButton href="/ledger/opening-balances/new" variant={active || drafts.length ? 'outline' : 'default'}>
              {active ? t('booksOpening.replace') : t('booksOpening.start')}
            </LinkButton>
          );
          return (
            <div className="space-y-6">
              {reversed && <Notice tone="warning" icon={AlertCircle}>{t('booksOpening.reversedWarning')}</Notice>}
              {!active && first_entry_date && <Notice tone="info">{t('booksOpening.journalsExist', { date: fmt.date(first_entry_date) })}</Notice>}
              {active && (
                <Panel title={t('booksOpening.activeTitle')}>
                  <Facts items={facts(active)} />
                  {active.reversal_id && active.reversal_status === 'draft' && (
                    <Notice tone="warning" className="mt-4">
                      {t('booksOpening.reversalWaiting')}{' '}
                      <Link href={`/journal/${active.reversal_id}`} className="font-medium underline">{t('booksOpening.openReversal')}</Link>
                    </Notice>
                  )}
                  <div className="mt-5 flex flex-wrap items-start gap-3">
                    <LinkButton href={`/journal/${active.id}`} variant="outline">{t('booksOpening.openJournal')}</LinkButton>
                    <ConfirmAction
                      variant="outline"
                      allowed={!draftAllowed.ok ? draftAllowed : active.reversal_id ? { ok: false, reason: t('journalIdEntryDetail.reverse.alreadyReversed', { reversedById: active.reversal_number ?? t('kit.draft') }) } : { ok: true }}
                      label={<><Undo2 /> {t('booksOpening.reverse')}</>}
                      title={t('booksOpening.reverseTitle')}
                      description={t('booksOpening.reverseDescription')}
                      confirmLabel={t('journalIdEntryDetail.reverse.confirmLabel')}
                      onConfirm={() => reverse(active)}
                    />
                    {start}
                  </div>
                </Panel>
              )}
              {drafts.length > 0 && (
                <Panel title={t('booksOpening.draftsTitle')} flush>
                  {active && <p className="border-b px-5 py-3 text-sm text-muted-foreground">{t('booksOpening.draftAfterReversal')}</p>}
                  <ul>
                    {drafts.map((draft) => (
                      <li key={draft.id} className="border-b px-5 py-4 last:border-b-0">
                        <Facts items={[...facts(draft), { label: t('booksJournal.author'), value: draft.drafted_by_name ?? '—' }]} />
                        <LinkButton href={`/journal/${draft.id}`} variant="outline" className="mt-3">{t('booksOpening.openDraft')}</LinkButton>
                      </li>
                    ))}
                  </ul>
                </Panel>
              )}
              {!active && drafts.length === 0 && (
                <div className="rounded-lg border bg-card">
                  <EmptyState title={t('booksOpening.none')} action={start || undefined}>{t('booksOpening.noneHint')}</EmptyState>
                </div>
              )}
              {!active && drafts.length > 0 && start}
              {!draftAllowed.ok && <p className="text-sm text-muted-foreground">{draftAllowed.reason}</p>}
            </div>
          );
        }}
      </LoadGate>
    </>
  );
}
