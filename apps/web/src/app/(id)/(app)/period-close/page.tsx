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
import { useTranslations } from 'next-intl';

export default function PeriodClosePage() {
  const t = useTranslations();

  const { can, periodLocked, setPeriodLocked } = useDemo();
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const allowed = can('lock');

  const steps = [
    { done: drafts.length === 0, title: t('periodClose.tinjau-draf-yang-tersisa'), body: `${drafts.length} draf belum diposting. Draf tidak masuk laporan; posting atau biarkan untuk bulan berikutnya.`, href: '/journal', warn: true },
    { done: true, title: t('periodClose.cocokkan-rekening-bank'), body: 'Selisih Rp 0 setelah setoran PPN dalam perjalanan.', href: '/bank' },
    { done: true, title: t('periodClose.setor-ppn-masa-desember'), body: 'JE-2026-1206 diposting 30 Des 2026: Rp 396.000 dibayar.', href: '/journal/JE-2026-1206' },
    { done: false, title: t('periodClose.selesaikan-pengecualian-pajak'), body: 'Faktur FK-2026-0002 belum terbit. PPN tetap terutang untuk Desember.', href: '/tax/FK-2026-0002', warn: true },
    { done: true, title: t('periodClose.periksa-neraca-saldo'), body: 'Debit sama dengan kredit: Rp 38.908.000.', href: '/ledger/trial-balance' },
  ];

  return (
    <>
      <PageHeader title={t('periodClose.tutup-buku')} description={t('periodClose.mengunci-periode-menolak-posting-baru-ke-b')} />
      <NoDataYet>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <Panel title={t('periodClose.daftar-periksa-desember-2026')} flush>
            <ol className="divide-y">
              {steps.map((s, i) => (
                <li key={s.title} className="flex gap-3.5 px-5 py-4">
                  {s.done ? (
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" aria-label={t('periodClose.selesai')} />
                  ) : s.warn ? (
                    <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-label={t('periodClose.perlu-tindakan')} />
                  ) : (
                    <Circle className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-label={t('periodClose.belum')} />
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
            <Panel title={t('periodClose.status-periode')}>
              <div className="flex items-center gap-3">
                {periodLocked ? <Lock className="size-5 text-muted-foreground" aria-hidden /> : <LockOpen className="size-5 text-primary" aria-hidden />}
                <div>
                  <div className="font-medium">{t('periodClose.desember-2026')}</div>
                  <div className="text-sm text-muted-foreground">{periodLocked ? t('periodClose.terkunci-posting-ke-bulan-ini-ditolak') : t('periodClose.terbuka-untuk-posting')}</div>
                </div>
                <span className="ml-auto">{periodLocked ? <Pill tone="neutral">{t('periodClose.terkunci')}</Pill> : <Pill tone="accent">{t('periodClose.terbuka')}</Pill>}</span>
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
                  toast(t('periodClose.prototipe-data-tidak-disimpan'), { description: periodLocked ? 'Periode dibuka kembali untuk sesi demo ini.' : t('periodClose.periode-dikunci-untuk-sesi-demo-ini-coba-p') });
                }}
              >
                {periodLocked && (
                  <Field label={t('periodClose.alasan-membuka-kembali')} htmlFor="reason" hint={t('periodClose.wajib-alasan-dicatat-di-jejak-audit')}>
                    <Input
                      id="reason"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      aria-invalid={tried && !reason.trim()}
                      aria-describedby={tried && !reason.trim() ? 'error-reason' : undefined}
                      className="h-9 bg-card"
                    />
                    {tried && !reason.trim() && <p id="error-reason" className="text-xs text-destructive">{t('periodClose.tulis-alasan-sebelum-membuka-periode')}</p>}
                  </Field>
                )}
                {periodLocked ? (
                  <GuardedButton type="submit" variant="outline" allowed={allowed}>{t('periodClose.buka-kembali-desember-2026')}</GuardedButton>
                ) : (
                  <ConfirmAction
                    allowed={allowed}
                    label={t('periodClose.kunci-desember-2026')}
                    title={t('periodClose.kunci-periode-desember-2026')}
                    description={t('periodClose.posting-baru-bertanggal-desember-akan-dito')}
                    confirmLabel={t('audit.kunci-periode')}
                    onConfirm={() => {
                      setPeriodLocked(true);
                      toast(t('periodClose.prototipe-data-tidak-disimpan'), { description: t('periodClose.periode-dikunci-untuk-sesi-demo-ini-coba-p') });
                    }}
                  />
                )}
              </form>
            </Panel>

            <Panel title={t('periodClose.periode-lain')} flush>
              <ul className="divide-y text-sm">
                <li className="flex items-center justify-between px-5 py-3"><span>{t('periodClose.januari-2027')}</span><span className="text-muted-foreground">{t('periodClose.belum-dimulai')}</span></li>
                <li className="flex items-center justify-between px-5 py-3"><span>{t('periodClose.november-2026')}</span><span className="text-muted-foreground">{t('periodClose.sebelum-pembukuan-dimulai')}</span></li>
              </ul>
            </Panel>
          </div>
        </div>
      </NoDataYet>
    </>
  );
}
