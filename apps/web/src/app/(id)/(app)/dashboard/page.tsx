'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertTriangle, BellRing, CheckCircle2, FileWarning } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useDemo } from '@/components/demo-context';
import { EntrySheet } from '@/components/entry-views';
import { LinkButton, NoDataYet, Notice, PageHeader, Panel } from '@/components/kit';
import { actorById, balanceOf, drafts, entryTotal, posted, ruleChangeNotice, statements, type JournalEntry } from '@/lib/demo-data';
import { uiText } from '@/i18n/labels';
import { date, rp } from '@/lib/format';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const s = statements();

const SHADES = ['bg-primary', 'bg-chart-2', 'bg-chart-4', 'bg-chart-5'];

function Bar({ parts, label }: { parts: { label: string; value: number }[]; label: string }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  return (
    <div>
      <div className="flex h-3 gap-px overflow-hidden rounded-sm" role="img" aria-label={label + ': ' + parts.map((p) => `${p.label} ${rp(p.value)}`).join(', ')}>
        {parts.map((p, i) => (
          <div key={p.label} className={SHADES[i]} style={{ width: `${(p.value / total) * 100}%` }} />
        ))}
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        {parts.map((p, i) => (
          <li key={p.label} className="flex items-center gap-1.5">
            <span className={`size-2 rounded-[2px] ${SHADES[i]}`} aria-hidden />
            {p.label} <span className="num text-foreground">{rp(p.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Equation() {
  const t = useTranslations();
const claimParts = [
  { label: t('purchasesNew.utang-usaha'), value: balanceOf('2-1010'), kind: 'l' },
  { label: 'Utang PPh', value: balanceOf('2-1030') + balanceOf('2-1040'), kind: 'l' },
  { label: 'Modal disetor', value: s.paidIn, kind: 'e' },
  { label: 'Laba tahun berjalan', value: s.profit, kind: 'e' },
];
const assetParts = [
  { label: t('paymentsPaymentForm.kas'), value: balanceOf('1-1010') },
  { label: t('reportsOpenDocuments.piutang-usaha'), value: balanceOf('1-1020') },
  { label: t('purchasesNew.persediaan'), value: balanceOf('1-1030') },
];

  return (
    <section aria-label={t('dashboard.persamaan-neraca')} className="rounded-lg border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold">{t('dashboard.posisi-keuangan-per-31-des-2026')}</h2>
        <span className="flex items-center gap-1.5 text-sm text-primary">
          <CheckCircle2 className="size-4" aria-hidden /> {t('dashboard.seimbang')} </span>
      </div>
      <div className="mt-5 grid grid-cols-1 gap-y-3 sm:grid-cols-[1fr_auto_1fr_auto_1fr] sm:items-end sm:gap-x-6">
        {[
          [t('dashboard.aset'), s.assets],
          ['=', null],
          [t('dashboard.liabilitas'), s.liabilities],
          ['+', null],
          [t('dashboard.ekuitas'), s.equity],
        ].map(([label, value]) =>
          value === null ? (
            <span key={label as string} className="hidden pb-1 text-2xl text-muted-foreground sm:block" aria-hidden>
              {label}
            </span>
          ) : (
            <div key={label as string} className="min-w-0">
              <div className="text-xs text-muted-foreground sm:text-sm">{label}</div>
              <div className="num text-xl font-semibold tracking-tight lg:text-[28px]">{rp(value as number)}</div>
            </div>
          ),
        )}
      </div>
      <div className="mt-6 space-y-5">
        <Bar parts={assetParts} label={t('dashboard.komposisi-aset')} />
        <Bar parts={claimParts} label={t('dashboard.komposisi-liabilitas-dan-ekuitas')} />
      </div>
    </section>
  );
}

export default function DashboardPage() {
  const t = useTranslations();
  const fmt = useFormat();

  const { company, can, fakeSave } = useDemo();
  const [inspect, setInspect] = useState<JournalEntry | null>(null);
  const [confirm, setConfirm] = useState<JournalEntry | null>(null);
  const figures = [
    { label: t('paymentsPaymentForm.kas'), code: '1-1010', value: balanceOf('1-1010'), href: '/ledger?account=1-1010' },
    { label: t('reportsOpenDocuments.piutang-usaha'), code: '1-1020', value: balanceOf('1-1020'), href: '/ledger?account=1-1020' },
    { label: 'Laba tahun berjalan', value: s.profit, href: '/reports/income-statement' },
    { label: 'Utang pajak (PPh)', value: balanceOf('2-1030') + balanceOf('2-1040'), href: '/tax' },
  ];

  return (
    <>
      <PageHeader
        title={t('dashboard.dasbor')}
        description={t('dashboard.p0-periode-desember-2026', { p0: company.name })}
        actions={company.hasData && can('draft').ok ? <LinkButton href="/journal/new">{t('dashboard.buat-jurnal')}</LinkButton> : undefined}
      />
      <NoDataYet>
        <div className="space-y-6">
          {company.pkp.status === 'pkp' && (
            <Notice tone="info" icon={BellRing}>
              <p className="font-medium">{uiText(t, ruleChangeNotice.title)}</p>
              <p>{uiText(t, ruleChangeNotice.body)}</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {ruleChangeNotice.actions.map((a) => <LinkButton key={a.href} href={a.href} variant="outline" className="h-8 bg-card">{uiText(t, a.label)}</LinkButton>)}
              </div>
            </Notice>
          )}
          <Equation />

          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-4">
            {figures.map((f) => (
              <Link key={f.label} href={f.href} className="group block bg-card p-5 hover:bg-muted">
                <dt className="text-sm text-muted-foreground">
                  {f.label}
                  {f.code && <span className="num ml-1.5 text-xs">{f.code}</span>}
                </dt>
                <dd className="num mt-1 text-lg font-semibold tracking-tight group-hover:underline">{rp(f.value)}</dd>
              </Link>
            ))}
          </dl>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Panel title={t('dashboard.menunggu-posting')} description={t('dashboard.draf-disusun-satu-orang-dan-diposting-oran')} flush>
              <ul className="divide-y">
                {drafts.map((d) => {
                  const allowed = can('post', d);
                  return (
                    <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
                      <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="num text-sm font-medium">{d.id}</span>
                          <span className="text-xs text-muted-foreground">{t('dashboard.oleh')} {actorById(d.draftedBy).name}</span>
                        </div>
                        <p className="truncate text-sm text-muted-foreground">{d.memo}</p>
                      </div>
                      <span className="num text-sm font-medium">{rp(entryTotal(d))}</span>
                      <div className="ml-auto flex gap-2 sm:ml-0">
                        <Button variant="outline" className="h-8" onClick={() => setInspect(d)}>
                          {t('dashboard.periksa')} </Button>
                        <Button
                          className="h-8"
                          disabled={!allowed.ok}
                          title={allowed.reason}
                          onClick={() => setConfirm(d)}
                        >
                          {t('dashboard.posting')} </Button>
                      </div>
                      {!allowed.ok && <p className="w-full text-xs text-muted-foreground">{allowed.reason}</p>}
                    </li>
                  );
                })}
              </ul>
            </Panel>

            <Panel title={t('dashboard.perlu-perhatian')} flush>
              <ul className="divide-y text-sm">
                <li className="flex gap-3 px-5 py-4">
                  <FileWarning className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                  <div>
                    <Link href="/tax/FK-2026-0002" className="font-medium hover:underline">{t('dashboard.faktur-fk-2026-0002-belum-terbit')}</Link>
                    <p className="text-muted-foreground">{t('dashboard.ppn-rp-660-000-tetap-terutang-untuk-masa-d')}</p>
                  </div>
                </li>
                <li className="flex gap-3 px-5 py-4">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                  <div>
                    <Link href="/tax/BP-2026-0001" className="font-medium hover:underline">{t('dashboard.bukti-potong-pph-23-belum-disetujui')}</Link>
                    <p className="text-muted-foreground">{t('dashboard.setor-rp-48-000-paling-lambat-15-jan-2027')}</p>
                  </div>
                </li>
                <li className="flex gap-3 px-5 py-4">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                  <div>
                    <Link href="/bank" className="font-medium hover:underline">{t('dashboard.rekonsiliasi-bank-cocok')}</Link>
                    <p className="text-muted-foreground">{t('dashboard.selisih-rp-0-setelah-1-pembayaran-dalam-pe')}</p>
                  </div>
                </li>
              </ul>
            </Panel>
          </div>

          <Panel title={t('dashboard.jurnal-terakhir-diposting')} action={<Link href="/journal" className="text-sm text-primary hover:underline">{t('dashboard.lihat-semua-jurnal')}</Link>} flush>
            <ul className="divide-y">
              {[...posted].reverse().slice(0, 4).map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => setInspect(e)} className="flex w-full flex-wrap items-baseline gap-x-4 px-5 py-3 text-left hover:bg-muted/60">
                    <span className="num w-24 text-sm text-muted-foreground">{fmt.date(e.date)}</span>
                    <span className="num text-sm">{e.id}</span>
                    <span className="hidden min-w-0 flex-1 truncate text-sm text-muted-foreground sm:block">{e.memo}</span>
                    <span className="num ml-auto text-sm font-medium">{rp(entryTotal(e))}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </NoDataYet>
      <EntrySheet entry={inspect} onClose={() => setInspect(null)} />
      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('dashboard.posting')} {confirm?.id}?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.memo}{t('dashboard.senilai')} {confirm && rp(entryTotal(confirm))}{t('dashboard.setelah-diposting-entri-tidak-bisa-diubah-')} </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('dashboard.batal')}</AlertDialogCancel>
            <Button onClick={() => { fakeSave(undefined, t('dashboard.p0-akan-diposting-ke-buku-besar', { p0: confirm!.id })); setConfirm(null); }}>{t('dashboard.posting')}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
