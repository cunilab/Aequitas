'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { NoDataYet, PageHeader, Pill } from '@/components/kit';
import { actorById, auditEvents, roleLabel, type AuditEvent } from '@/lib/demo-data';
import { dateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

const ACTION_LABEL: Record<AuditEvent['action'], string> = {
  POSTING: 'Posting',
  REVERSAL: 'Pembalikan',
  LOCK: 'Kunci periode',
  UNLOCK: 'Buka periode',
  SETTINGS: 'Pengaturan',
  DRAFT: 'Draf dibuat',
};
const FILTERS = ['ALL', 'POSTING', 'DRAFT', 'SETTINGS', 'LOCK'] as const;

export default function AuditPage() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL');
  const rows = [...auditEvents].reverse().filter((e) => filter === 'ALL' || e.action === filter || (filter === 'LOCK' && e.action === 'UNLOCK'));
  return (
    <>
      <PageHeader title="Jejak Audit" description="Catatan berurutan yang hanya bisa ditambah. Tidak ada catatan yang diubah atau dihapus." />
      <NoDataYet>
        <div role="group" aria-label="Saring tindakan" className="mb-4 inline-flex flex-wrap rounded-md border bg-card p-0.5">
          {FILTERS.map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn('rounded-[5px] px-3 py-1.5 text-sm text-muted-foreground', filter === f && 'bg-secondary font-medium text-foreground')}>
              {f === 'ALL' ? 'Semua' : f === 'LOCK' ? 'Kunci dan buka' : ACTION_LABEL[f]}
            </button>
          ))}
        </div>
        <div className="rounded-lg border bg-card">
          {rows.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted-foreground">Belum ada periode yang dikunci atau dibuka. Catatan muncul di sini saat Penutup Buku mengunci Desember 2026.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14 pl-5 text-right">No.</TableHead>
                  <TableHead>Waktu</TableHead>
                  <TableHead>Pelaku</TableHead>
                  <TableHead>Tindakan</TableHead>
                  <TableHead className="pr-5">Ringkasan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((e) => (
                  <TableRow key={e.seq} className="align-top">
                    <TableCell className="num pl-5 text-right text-muted-foreground">{e.seq}</TableCell>
                    <TableCell className="num whitespace-nowrap text-muted-foreground">{dateTime(e.at)}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {actorById(e.actor).name}
                      <span className="block text-xs text-muted-foreground">{roleLabel(e.role)}</span>
                    </TableCell>
                    <TableCell>
                      <Pill tone={e.action === 'POSTING' ? 'accent' : e.action === 'DRAFT' ? 'neutral' : 'muted'}>{ACTION_LABEL[e.action]}</Pill>
                      {e.selfPosted && <Pill tone="warning" className="ml-1.5">Disetujui sendiri</Pill>}
                    </TableCell>
                    <TableCell className="pr-5 whitespace-normal">
                      {e.target.startsWith('JE-') ? <Link href={`/journal/${e.target}`} className="num font-medium hover:underline">{e.target}</Link> : <span className="font-medium">{e.target}</span>}
                      <span className="block text-muted-foreground">{e.summary}</span>
                      {e.reason && <span className="block text-xs text-muted-foreground">Alasan: {e.reason}</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </NoDataYet>
    </>
  );
}
