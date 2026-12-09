'use client';

import Link from 'next/link';
import { Undo2 } from 'lucide-react';
import { useDemo } from '@/components/demo-context';
import { EntryLinesTable } from '@/components/entry-views';
import { ConfirmAction } from '@/components/confirm';
import { HistoryButton, RESTORE_POSTED } from '@/components/history';
import { EntryStatus, Facts, PageHeader, Panel } from '@/components/kit';
import { actorById, auditEvents, entries, entryById, entryTotal, partyById, simpleHistory } from '@/lib/demo-data';
import { roleLabel, uiText } from '@/i18n/labels';
import { useStore } from '@/lib/demo-store';
import { date, dateTime, rp } from '@/lib/format';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

export function EntryDetail({ id }: { id: string }) {
  const t = useTranslations();
  const fmt = useFormat();

  const { can, canDiscard, recordPost, fakeSave, periodLocked, actorId, company } = useDemo();
  const trail = useStore().trail[company.id] ?? [];
  const entry = entryById(id)!;
  const self = entry.draftedBy === actorId;
  const party = partyById(entry.partyId);
  const history = [...auditEvents, ...trail].filter((a) => a.target === entry.id);
  const reversedBy = entries.find((e) => e.reversalOf === entry.id);
  const reverseAllowed = !can('draft').ok ? can('draft') : reversedBy ? { ok: false, reason: t('journalIdEntryDetail.reverse.alreadyReversed', { reversedById: reversedBy.id }) } : entry.reversalOf ? { ok: false, reason: t('journalIdEntryDetail.reverse.cannotReverseAgain') } : periodLocked ? { ok: false, reason: t('journalIdEntryDetail.reverse.periodLocked') } : { ok: true };

  return (
    <>
      <PageHeader
        back={{ href: '/journal', label: t('appShell.navJournal') }}
        title={entry.id}
        description={entry.memo}
        actions={
          <>
            <HistoryButton
              record={t('journalIdEntryDetail.journalEntryEntryid', { entryId: entry.id })}
              versions={simpleHistory(
                `journal:${entry.id}`,
                { Tanggal: fmt.date(entry.date), Memo: entry.memo, Pihak: party?.name ?? 'Tanpa pihak', Baris: `${entry.lines.length} baris`, 'Total debit': rp(entryTotal(entry)), Status: t('docViews.draft') },
                { at: entry.draftedAt, by: actorById(entry.draftedBy).name, action: 'Draf dibuat' },
                entry.postedBy ? [{ at: entry.postedAt!, by: actorById(entry.postedBy).name, action: 'Diposting', set: { Status: t('docViews.posted') } }] : [],
              )}
              restore={entry.status === 'posted' ? RESTORE_POSTED : can('draft')}
              onRestore={(m) => fakeSave(undefined, m)}
            />
            <EntryStatus status={entry.status} />
          </>
        }
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-6">
          <Panel>
            <Facts
              items={[
                { label: t('journalIdEntryDetail.entryDate'), value: <span className="num">{fmt.date(entry.date)}</span> },
                { label: t('docViews.party'), value: party?.name ?? 'Tanpa pihak' },
                { label: t('journalIdEntryDetail.counterpartyNpwp'), value: <span className="num">{party?.npwp ?? '—'}</span> },
                { label: 'NITKU', value: <span className="num">{party?.nitku ?? '—'}</span> },
                { label: t('entryViews.taxDocuments'), value: entry.taxDocId ? <Link className="num text-primary hover:underline" href={`/tax/${entry.taxDocId}`}>{entry.taxDocId}</Link> : t('adminTaxRules.none') },
                { label: t('reportsReportFrame.period'), value: t('periodClose.december2026') },
                ...(entry.reversalOf ? [{ label: t('journalIdEntryDetail.reverseAnEntry'), value: <Link className="num text-primary hover:underline" href={`/journal/${entry.reversalOf}`}>{entry.reversalOf}</Link> }] : []),
                ...(reversedBy ? [{ label: t('journalIdEntryDetail.reversedBy'), value: <Link className="num text-primary hover:underline" href={`/journal/${reversedBy.id}`}>{reversedBy.id}</Link> }] : []),
              ]}
            />
          </Panel>
          <Panel title={t('journalIdEntryDetail.journalLines')} flush>
            <EntryLinesTable entry={entry} />
          </Panel>
        </div>

        <aside className="space-y-6">
          <Panel title={entry.status === 'draft' ? t('journalIdEntryDetail.action') : t('journalIdEntryDetail.correction')}>
            {entry.status === 'draft' ? (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">{t('journalIdEntryDetail.postingPutsEntryGeneralLedger')}</p>
                <ConfirmAction
                  allowed={can('post', entry)}
                  label={t('journalIdEntryDetail.post.button')}
                  title={t('journalIdEntryDetail.post.confirmTitle', { entryId: entry.id })}
                  description={t('journalIdEntryDetail.post.confirmDescription', { selfApprovalNote: self ? t('journalIdEntryDetail.selfApprovalNotice') : '' })}
                  confirmLabel={t('dashboard.post')}
                  needReason={self}
                  onConfirm={(reason) => { recordPost(entry, reason); fakeSave(undefined, t('journalIdEntryDetail.post.successToast', { entryId: entry.id })); }}
                />
                <ConfirmAction
                  variant="outline"
                  allowed={canDiscard(entry.draftedBy)}
                  label={t('journalIdEntryDetail.discard.button')}
                  title={t('journalIdEntryDetail.discard.confirmTitle')}
                  description={t('journalIdEntryDetail.theDraftDiscardedLeavesLists')}
                  confirmLabel={t('journalIdEntryDetail.discard.button')}
                  needReason
                  onConfirm={() => fakeSave('/journal', t('journalIdEntryDetail.discard.confirmDescription'))}
                />
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  {t('journalIdEntryDetail.aPostedEntryPermanentCorrect')} </p>
                <ConfirmAction
                  variant="outline"
                  allowed={reverseAllowed}
                  label={<><Undo2 /> {t('journalIdEntryDetail.reverse.button')}</>}
                  title={t('journalIdEntryDetail.reverse.confirmTitle', { entryId: entry.id })}
                  description={t('journalIdEntryDetail.reverse.confirmDescription')}
                  confirmLabel={t('journalIdEntryDetail.reverse.confirmLabel')}
                  needReason
                  onConfirm={() => fakeSave('/journal', t('journalIdEntryDetail.reverse.draftCreated', { entryId: entry.id }))}
                />
              </div>
            )}
          </Panel>

          <Panel title={t('journalIdEntryDetail.timeline')}>
            <ol className="space-y-4 text-sm">
              <li>
                <div className="font-medium">{t('journalIdEntryDetail.preparedBy')} {actorById(entry.draftedBy).name}</div>
                <div className="num text-xs text-muted-foreground">{fmt.dateTime(entry.draftedAt)}</div>
              </li>
              {entry.postedBy && (
                <li>
                  <div className="font-medium">{t('journalIdEntryDetail.postedBy')} {actorById(entry.postedBy).name}</div>
                  <div className="num text-xs text-muted-foreground">{fmt.dateTime(entry.postedAt!)}</div>
                </li>
              )}
              {history.map((h) => (
                <li key={h.seq} className="text-xs text-muted-foreground">
                  {t('journalIdEntryDetail.auditTrail')}{h.seq}: {uiText(t, h.summary)} {h.role && `(${roleLabel(t, h.role)})`}
                  {h.selfPosted && h.reason && <span className="block text-foreground">{t('journalIdEntryDetail.reasonForSelfApproval')} {h.reason}</span>}
                </li>
              ))}
            </ol>
          </Panel>
        </aside>
      </div>
    </>
  );
}
