'use client';

import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Circle, Lock, LockOpen } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useDemo } from '@/components/demo-context';
import { ConfirmAction } from '@/components/confirm';
import { Field, GuardedButton, NoDataYet, PageHeader, Panel, Pill } from '@/components/kit';
import { drafts } from '@/lib/demo-data';

export default function PeriodClosePage() {
  const { can, periodLocked, setPeriodLocked } = useDemo();
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const allowed = can('lock');

  const steps = [
    { done: drafts.length === 0, title: 'Tinjau draf yang tersisa', body: `${drafts.length} draf belum diposting. Draf tidak masuk laporan; posting atau biarkan untuk bulan berikutnya.`, href: '/jurnal', warn: true },
    { done: true, title: 'Cocokkan rekening bank', body: 'Selisih Rp 0 setelah setoran PPN dalam perjalanan.', href: '/bank' },
    { done: true, title: 'Setor PPN masa Desember', body: 'JE-2026-1206 diposting 30 Des 2026: Rp 396.000 dibayar.', href: '/jurnal/JE-2026-1206' },
    { done: false, title: 'Selesaikan pengecualian pajak', body: 'Faktur FK-2026-0002 belum terbit. PPN tetap terutang untuk Desember.', href: '/pajak/FK-2026-0002', warn: true },
    { done: true, title: 'Periksa neraca saldo', body: 'Debit sama dengan kredit: Rp 38.908.000.', href: '/buku-besar/neraca-saldo' },
  ];

  return (
    <>
      <PageHeader title="Tutup Buku" description="Mengunci periode menolak posting baru ke bulan itu. Draf tetap bisa disimpan, dan periode bisa dibuka kembali dengan alasan yang tercatat." />
      <NoDataYet>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <Panel title="Daftar periksa Desember 2026" flush>
            <ol className="divide-y">
              {steps.map((s, i) => (
                <li key={s.title} className="flex gap-3.5 px-5 py-4">
                  {s.done ? (
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" aria-label="Selesai" />
                  ) : s.warn ? (
                    <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-label="Perlu tindakan" />
                  ) : (
                    <Circle className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-label="Belum" />
                  )}
                  <div className="min-w-0 text-sm">
                    <Link href={s.href} className="font-medium hover:underline">
                      <span className="num mr-1.5 text-muted-foreground">{i + 1}.</span>
                      {s.title}
                    </Link>
                    <p className="mt-0.5 text-muted-foreground">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Panel>

          <div className="space-y-6">
            <Panel title="Status periode">
              <div className="flex items-center gap-3">
                {periodLocked ? <Lock className="size-5 text-muted-foreground" aria-hidden /> : <LockOpen className="size-5 text-primary" aria-hidden />}
                <div>
                  <div className="font-medium">Desember 2026</div>
                  <div className="text-sm text-muted-foreground">{periodLocked ? 'Terkunci. Posting ke bulan ini ditolak.' : 'Terbuka untuk posting.'}</div>
                </div>
                <span className="ml-auto">{periodLocked ? <Pill tone="neutral">Terkunci</Pill> : <Pill tone="accent">Terbuka</Pill>}</span>
              </div>
              <form
                className="mt-5 space-y-4 border-t pt-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  setTried(true);
                  if (periodLocked && !reason.trim()) return;
                  setPeriodLocked(!periodLocked);
                  setReason('');
                  setTried(false);
                  toast('Prototipe: data tidak disimpan', { description: periodLocked ? 'Periode dibuka kembali untuk sesi demo ini.' : 'Periode dikunci untuk sesi demo ini. Coba posting draf.' });
                }}
              >
                {periodLocked && (
                  <Field label="Alasan membuka kembali" htmlFor="alasan" hint="Wajib. Alasan dicatat di jejak audit.">
                    <Input
                      id="alasan"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      aria-invalid={tried && !reason.trim()}
                      aria-describedby={tried && !reason.trim() ? 'alasan-galat' : undefined}
                      className="h-9 bg-card"
                    />
                    {tried && !reason.trim() && <p id="alasan-galat" className="text-xs text-destructive">Tulis alasan sebelum membuka periode.</p>}
                  </Field>
                )}
                {periodLocked ? (
                  <GuardedButton type="submit" variant="outline" allowed={allowed}>Buka kembali Desember 2026</GuardedButton>
                ) : (
                  <ConfirmAction
                    allowed={allowed}
                    label="Kunci Desember 2026"
                    title="Kunci periode Desember 2026?"
                    description="Posting baru bertanggal Desember akan ditolak. Draf tetap bisa disusun. Kunci bisa dibuka kembali oleh Penutup Buku dengan alasan tertulis."
                    confirmLabel="Kunci periode"
                    onConfirm={() => {
                      setPeriodLocked(true);
                      toast('Prototipe: data tidak disimpan', { description: 'Periode dikunci untuk sesi demo ini. Coba posting draf.' });
                    }}
                  />
                )}
              </form>
            </Panel>

            <Panel title="Periode lain" flush>
              <ul className="divide-y text-sm">
                <li className="flex items-center justify-between px-5 py-3"><span>Januari 2027</span><span className="text-muted-foreground">Belum dimulai</span></li>
                <li className="flex items-center justify-between px-5 py-3"><span>November 2026</span><span className="text-muted-foreground">Sebelum pembukuan dimulai</span></li>
              </ul>
            </Panel>
          </div>
        </div>
      </NoDataYet>
    </>
  );
}
