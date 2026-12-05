'use client';

import Link from 'next/link';
import { Undo2 } from 'lucide-react';
import { useDemo } from '@/components/demo-context';
import { EntryLinesTable } from '@/components/entry-views';
import { ConfirmAction } from '@/components/confirm';
import { HistoryButton, RESTORE_POSTED } from '@/components/history';
import { EntryStatus, Facts, PageHeader, Panel } from '@/components/kit';
import { actorById, auditEvents, entries, entryById, entryTotal, partyById, roleLabel, simpleHistory } from '@/lib/demo-data';
import { useStore } from '@/lib/demo-store';
import { date, dateTime, rp } from '@/lib/format';

export function EntryDetail({ id }: { id: string }) {
  const { can, canDiscard, recordPost, fakeSave, periodLocked, actorId, company } = useDemo();
  const trail = useStore().trail[company.id] ?? [];
  const entry = entryById(id)!;
  const self = entry.draftedBy === actorId;
  const party = partyById(entry.partyId);
  const history = [...auditEvents, ...trail].filter((a) => a.target === entry.id);
  const reversedBy = entries.find((e) => e.reversalOf === entry.id);
  const reverseAllowed = !can('draft').ok ? can('draft') : reversedBy ? { ok: false, reason: `Sudah dibalik oleh ${reversedBy.id}. Entri hanya bisa dibalik sekali.` } : entry.reversalOf ? { ok: false, reason: 'Entri pembalik tidak dapat dibalik lagi.' } : periodLocked ? { ok: false, reason: 'Periode terkunci. Pembalikan harus diposting di periode terbuka.' } : { ok: true };

  return (
    <>
      <PageHeader
        back={{ href: '/journal', label: 'Jurnal' }}
        title={entry.id}
        description={entry.memo}
        actions={
          <>
            <HistoryButton
              record={`Entri jurnal ${entry.id}`}
              versions={simpleHistory(
                `journal:${entry.id}`,
                { Tanggal: date(entry.date), Memo: entry.memo, Pihak: party?.name ?? 'Tanpa pihak', Baris: `${entry.lines.length} baris`, 'Total debit': rp(entryTotal(entry)), Status: 'Draf' },
                { at: entry.draftedAt, by: actorById(entry.draftedBy).name, action: 'Draf dibuat' },
                entry.postedBy ? [{ at: entry.postedAt!, by: actorById(entry.postedBy).name, action: 'Diposting', set: { Status: 'Diposting' } }] : [],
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
                { label: 'Tanggal entri', value: <span className="num">{date(entry.date)}</span> },
                { label: 'Pihak', value: party?.name ?? 'Tanpa pihak' },
                { label: 'NPWP pihak', value: <span className="num">{party?.npwp ?? '—'}</span> },
                { label: 'NITKU', value: <span className="num">{party?.nitku ?? '—'}</span> },
                { label: 'Dokumen pajak', value: entry.taxDocId ? <Link className="num text-primary hover:underline" href={`/tax/${entry.taxDocId}`}>{entry.taxDocId}</Link> : 'Tidak ada' },
                { label: 'Periode', value: 'Desember 2026' },
                ...(entry.reversalOf ? [{ label: 'Membalik entri', value: <Link className="num text-primary hover:underline" href={`/journal/${entry.reversalOf}`}>{entry.reversalOf}</Link> }] : []),
                ...(reversedBy ? [{ label: 'Dibalik oleh', value: <Link className="num text-primary hover:underline" href={`/journal/${reversedBy.id}`}>{reversedBy.id}</Link> }] : []),
              ]}
            />
          </Panel>
          <Panel title="Baris jurnal" flush>
            <EntryLinesTable entry={entry} />
          </Panel>
        </div>

        <aside className="space-y-6">
          <Panel title={entry.status === 'draft' ? 'Tindakan' : 'Koreksi'}>
            {entry.status === 'draft' ? (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">Posting memasukkan entri ke buku besar. Setelah diposting, entri tidak bisa diubah.</p>
                <ConfirmAction
                  allowed={can('post', entry)}
                  label="Posting entri"
                  title={`Posting ${entry.id}?`}
                  description={`Entri masuk ke buku besar dan laporan. Setelah diposting, entri tidak bisa diubah atau dihapus; koreksi hanya lewat entri pembalik.${self ? ' Anda memposting draf sendiri (persetujuan sendiri aktif): alasan wajib dan ditandai di jejak audit.' : ''}`}
                  confirmLabel="Posting"
                  needReason={self}
                  onConfirm={(reason) => { recordPost(entry, reason); fakeSave(undefined, `${entry.id} diposting ke buku besar.`); }}
                />
                <ConfirmAction
                  variant="outline"
                  allowed={canDiscard(entry.draftedBy)}
                  label="Buang draf"
                  title="Buang draf ini?"
                  description="Draf berstatus dibuang: tidak muncul di daftar dan laporan, tanpa efek ke buku besar. Semua versinya tetap tersimpan di Riwayat dan jejak audit."
                  confirmLabel="Buang draf"
                  needReason
                  onConfirm={() => fakeSave('/journal', 'Draf akan dibuang. Baris tetap tercatat di jejak audit.')}
                />
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Entri diposting bersifat tetap. Untuk mengoreksi, buat entri pembalik dengan debit dan kredit ditukar. Entri ini hanya bisa dibalik sekali.
                </p>
                <ConfirmAction
                  variant="outline"
                  allowed={reverseAllowed}
                  label={<><Undo2 /> Buat entri pembalik</>}
                  title={`Balik ${entry.id}?`}
                  description="Draf entri baru dengan debit dan kredit ditukar akan dibuat. Entri asli tetap berstatus diposting. Setelah pembalik diposting, entri ini tidak bisa dibalik lagi."
                  confirmLabel="Buat draf pembalik"
                  needReason
                  onConfirm={() => fakeSave('/journal', `Draf ${entry.id}-REV akan dibuat untuk diposting Peninjau.`)}
                />
              </div>
            )}
          </Panel>

          <Panel title="Kronologi">
            <ol className="space-y-4 text-sm">
              <li>
                <div className="font-medium">Disusun oleh {actorById(entry.draftedBy).name}</div>
                <div className="num text-xs text-muted-foreground">{dateTime(entry.draftedAt)}</div>
              </li>
              {entry.postedBy && (
                <li>
                  <div className="font-medium">Diposting oleh {actorById(entry.postedBy).name}</div>
                  <div className="num text-xs text-muted-foreground">{dateTime(entry.postedAt!)}</div>
                </li>
              )}
              {history.map((h) => (
                <li key={h.seq} className="text-xs text-muted-foreground">
                  Jejak audit #{h.seq}: {h.summary} {h.role && `(${roleLabel(h.role)})`}
                  {h.selfPosted && h.reason && <span className="block text-foreground">Alasan persetujuan sendiri: {h.reason}</span>}
                </li>
              ))}
            </ol>
          </Panel>
        </aside>
      </div>
    </>
  );
}
