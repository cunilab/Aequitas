'use client';

import Link from 'next/link';
import { Undo2 } from 'lucide-react';
import { useDemo } from '@/components/demo-context';
import { EntryLinesTable } from '@/components/entry-views';
import { EntryStatus, Facts, GuardedButton, PageHeader, Panel } from '@/components/kit';
import { actorById, auditEvents, entryById, partyById, roleLabel } from '@/lib/demo-data';
import { date, dateTime } from '@/lib/format';

export function EntryDetail({ id }: { id: string }) {
  const { can, fakeSave, periodLocked } = useDemo();
  const entry = entryById(id)!;
  const party = partyById(entry.partyId);
  const history = auditEvents.filter((a) => a.target === entry.id);
  const reverseAllowed = !can('draft').ok ? can('draft') : periodLocked ? { ok: false, reason: 'Periode terkunci. Pembalikan harus diposting di periode terbuka.' } : { ok: true };

  return (
    <>
      <PageHeader
        back={{ href: '/jurnal', label: 'Jurnal' }}
        title={entry.id}
        description={entry.memo}
        actions={<EntryStatus status={entry.status} />}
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
                { label: 'Dokumen pajak', value: entry.taxDocId ? <Link className="num text-primary hover:underline" href={`/pajak/${entry.taxDocId}`}>{entry.taxDocId}</Link> : 'Tidak ada' },
                { label: 'Periode', value: 'Desember 2026' },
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
                <GuardedButton allowed={can('post', entry)} onClick={() => fakeSave('/jurnal', `${entry.id} akan diposting ke buku besar.`)}>
                  Posting entri
                </GuardedButton>
                <GuardedButton variant="outline" allowed={can('draft')} onClick={() => fakeSave('/jurnal', 'Draf akan dibuang. Baris tetap tercatat di jejak audit.')}>
                  Buang draf
                </GuardedButton>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Entri diposting bersifat tetap. Untuk mengoreksi, buat entri pembalik dengan debit dan kredit ditukar. Entri ini hanya bisa dibalik sekali.
                </p>
                <GuardedButton variant="outline" allowed={reverseAllowed} onClick={() => fakeSave('/jurnal', `Draf ${entry.id}-REV akan dibuat untuk diposting Peninjau.`)}>
                  <Undo2 /> Buat entri pembalik
                </GuardedButton>
              </div>
            )}
          </Panel>

          <Panel title="Riwayat">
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
                  Jejak audit #{h.seq}: {h.summary} ({roleLabel(h.role)})
                </li>
              ))}
            </ol>
          </Panel>
        </aside>
      </div>
    </>
  );
}
