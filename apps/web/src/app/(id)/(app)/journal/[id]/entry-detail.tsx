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
  const reverseAllowed = !can('draft').ok ? can('draft') : reversedBy ? { ok: false, reason: t('journalIdEntryDetail.sudah-dibalik-oleh-p0-entri-hanya-bisa-d', { p0: reversedBy.id }) } : entry.reversalOf ? { ok: false, reason: t('journalIdEntryDetail.entri-pembalik-tidak-dapat-dibalik-lagi') } : periodLocked ? { ok: false, reason: t('journalIdEntryDetail.periode-terkunci-pembalikan-harus-dipostin') } : { ok: true };

  return (
    <>
      <PageHeader
        back={{ href: '/journal', label: t('appShell.navJournal') }}
        title={entry.id}
        description={entry.memo}
        actions={
          <>
            <HistoryButton
              record={t('journalIdEntryDetail.entri-jurnal-p0', { p0: entry.id })}
              versions={simpleHistory(
                `journal:${entry.id}`,
                { Tanggal: fmt.date(entry.date), Memo: entry.memo, Pihak: party?.name ?? 'Tanpa pihak', Baris: `${entry.lines.length} baris`, 'Total debit': rp(entryTotal(entry)), Status: t('docViews.draf') },
                { at: entry.draftedAt, by: actorById(entry.draftedBy).name, action: 'Draf dibuat' },
                entry.postedBy ? [{ at: entry.postedAt!, by: actorById(entry.postedBy).name, action: 'Diposting', set: { Status: t('docViews.diposting') } }] : [],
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
                { label: t('journalIdEntryDetail.tanggal-entri'), value: <span className="num">{fmt.date(entry.date)}</span> },
                { label: t('docViews.pihak'), value: party?.name ?? 'Tanpa pihak' },
                { label: t('journalIdEntryDetail.npwp-pihak'), value: <span className="num">{party?.npwp ?? '—'}</span> },
                { label: 'NITKU', value: <span className="num">{party?.nitku ?? '—'}</span> },
                { label: t('entryViews.dokumen-pajak'), value: entry.taxDocId ? <Link className="num text-primary hover:underline" href={`/tax/${entry.taxDocId}`}>{entry.taxDocId}</Link> : t('adminTaxRules.tidak-ada') },
                { label: t('reportsReportFrame.periode'), value: t('periodClose.desember-2026') },
                ...(entry.reversalOf ? [{ label: t('journalIdEntryDetail.membalik-entri'), value: <Link className="num text-primary hover:underline" href={`/journal/${entry.reversalOf}`}>{entry.reversalOf}</Link> }] : []),
                ...(reversedBy ? [{ label: t('journalIdEntryDetail.dibalik-oleh'), value: <Link className="num text-primary hover:underline" href={`/journal/${reversedBy.id}`}>{reversedBy.id}</Link> }] : []),
              ]}
            />
          </Panel>
          <Panel title={t('journalIdEntryDetail.baris-jurnal')} flush>
            <EntryLinesTable entry={entry} />
          </Panel>
        </div>

        <aside className="space-y-6">
          <Panel title={entry.status === 'draft' ? t('journalIdEntryDetail.tindakan') : t('journalIdEntryDetail.koreksi')}>
            {entry.status === 'draft' ? (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">{t('journalIdEntryDetail.posting-memasukkan-entri-ke-buku-besar-set')}</p>
                <ConfirmAction
                  allowed={can('post', entry)}
                  label={t('journalIdEntryDetail.posting-entri')}
                  title={t('journalIdEntryDetail.posting-p0', { p0: entry.id })}
                  description={t('journalIdEntryDetail.entri-masuk-ke-buku-besar-dan-laporan-se', { p0: self ? t('journalIdEntryDetail.anda-memposting-draf-sendiri-persetujuan-s') : '' })}
                  confirmLabel={t('dashboard.posting')}
                  needReason={self}
                  onConfirm={(reason) => { recordPost(entry, reason); fakeSave(undefined, t('journalIdEntryDetail.p0-diposting-ke-buku-besar', { p0: entry.id })); }}
                />
                <ConfirmAction
                  variant="outline"
                  allowed={canDiscard(entry.draftedBy)}
                  label={t('journalIdEntryDetail.buang-draf')}
                  title={t('journalIdEntryDetail.buang-draf-ini')}
                  description={t('journalIdEntryDetail.draf-berstatus-dibuang-tidak-muncul-di-daf')}
                  confirmLabel={t('journalIdEntryDetail.buang-draf')}
                  needReason
                  onConfirm={() => fakeSave('/journal', t('journalIdEntryDetail.draf-akan-dibuang-baris-tetap-tercatat-di'))}
                />
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  {t('journalIdEntryDetail.entri-diposting-bersifat-tetap-untuk-mengo')} </p>
                <ConfirmAction
                  variant="outline"
                  allowed={reverseAllowed}
                  label={<><Undo2 /> {t('journalIdEntryDetail.buat-entri-pembalik')}</>}
                  title={t('journalIdEntryDetail.balik-p0', { p0: entry.id })}
                  description={t('journalIdEntryDetail.draf-entri-baru-dengan-debit-dan-kredit-di')}
                  confirmLabel={t('journalIdEntryDetail.buat-draf-pembalik')}
                  needReason
                  onConfirm={() => fakeSave('/journal', t('journalIdEntryDetail.draf-p0-rev-akan-dibuat-untuk-diposting', { p0: entry.id }))}
                />
              </div>
            )}
          </Panel>

          <Panel title={t('journalIdEntryDetail.kronologi')}>
            <ol className="space-y-4 text-sm">
              <li>
                <div className="font-medium">{t('journalIdEntryDetail.disusun-oleh')} {actorById(entry.draftedBy).name}</div>
                <div className="num text-xs text-muted-foreground">{fmt.dateTime(entry.draftedAt)}</div>
              </li>
              {entry.postedBy && (
                <li>
                  <div className="font-medium">{t('journalIdEntryDetail.diposting-oleh')} {actorById(entry.postedBy).name}</div>
                  <div className="num text-xs text-muted-foreground">{fmt.dateTime(entry.postedAt!)}</div>
                </li>
              )}
              {history.map((h) => (
                <li key={h.seq} className="text-xs text-muted-foreground">
                  {t('journalIdEntryDetail.jejak-audit')}{h.seq}: {uiText(t, h.summary)} {h.role && `(${roleLabel(t, h.role)})`}
                  {h.selfPosted && h.reason && <span className="block text-foreground">{t('journalIdEntryDetail.alasan-persetujuan-sendiri')} {h.reason}</span>}
                </li>
              ))}
            </ol>
          </Panel>
        </aside>
      </div>
    </>
  );
}
