'use client';

import { useState, type ReactNode } from 'react';
import { Choice } from '@/components/choice';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDemo } from '@/components/demo-context';
import { NoDataYet, PageHeader, SubNav } from '@/components/kit';
import { num } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';

/** PDF and XLSX buttons; the prototype only shows a toast. */
export function ExportButtons({ what }: { what: string }) {
  const t = useTranslations();
  const { fakeSave } = useDemo();
  return (
    <>
      <Button variant="outline" className="h-9" onClick={() => fakeSave(undefined, t('reportsReportFrame.di-aplikasi-sungguhan-p0-diunduh-sebagai', { p0: what }))}>
        <Download /> PDF
      </Button>
      <Button variant="outline" className="h-9" onClick={() => fakeSave(undefined, t('reportsReportFrame.di-aplikasi-sungguhan-p0-diunduh-sebagai-2', { p0: what }))}>
        <Download /> XLSX
      </Button>
    </>
  );
}

export type ReportRow = { label: string; value?: number; kind?: 'item' | 'subtotal' | 'total' | 'heading'; indent?: boolean };

export function Framework() {
  const t = useTranslations();

  return (
    <div role="radiogroup" aria-label={t('reportsReportFrame.kerangka-pelaporan')} className="inline-flex items-center rounded-md border bg-card p-0.5 text-sm">
      <span role="radio" aria-checked="true" tabIndex={0} className="rounded-[5px] bg-secondary px-3 py-1.5 font-medium">{t('reportsReportFrame.sak-emkm')}</span>
      <span role="radio" aria-checked="false" aria-disabled="true" className="flex cursor-not-allowed items-center gap-2 px-3 py-1.5 text-muted-foreground">
        {t('reportsReportFrame.sak-ep')} <span className="rounded-full border px-1.5 text-[11px]">{t('reportsReportFrame.segera-hadir')}</span>
      </span>
    </div>
  );
}

export function ReportFrame({ title, subtitle, rows, note }: { title: string; subtitle: string; rows: ReportRow[]; note?: ReactNode }) {
  const t = useTranslations();
  const COMPARE = [
    { value: 'prior', label: t('reportsReportFrame.periode-sebelumnya-nov-2026') },
    { value: 'none', label: t('reportsReportFrame.tanpa-komparatif') },
  ];

  const { company } = useDemo();
  const [compare, setCompare] = useState<string | null>('prior');
  const cols = compare === 'prior' ? 3 : 2;
  return (
    <>
      <PageHeader
        title={t('reportsReportFrame.laporan')}
        description={t('reportsReportFrame.laporan-keuangan-dihitung-dari-entri-yang-')}
        actions={
          <>
            <Framework />
            <ExportButtons what={title.toLowerCase()} />
          </>
        }
      />
      <SubNav items={[
        { href: '/reports/financial-position', label: t('reportsReportFrame.posisi-keuangan') },
        { href: '/reports/income-statement', label: t('reportsReportFrame.laba-rugi') },
        { href: '/reports/notes', label: t('reportsReportFrame.catatan-calk') },
        { href: '/reports/open-documents', label: t('reportsReportFrame.dokumen-belum-lunas') },
      ]} />
      <NoDataYet>
        <div className="mb-4 flex flex-wrap items-end gap-4">
          <div className="w-44 space-y-1.5">
            <label htmlFor="period" className="text-sm font-medium">{t('reportsReportFrame.periode')}</label>
            <Choice id="period" value="2026-12" onChange={() => {}} options={[{ value: '2026-12', label: t('periodClose.desember-2026') }]} />
          </div>
          <div className="w-64 space-y-1.5">
            <label htmlFor="comparative" className="text-sm font-medium">{t('reportsReportFrame.kolom-komparatif')}</label>
            <Choice id="comparative" value={compare} onChange={setCompare} options={COMPARE} />
          </div>
        </div>
        <article className="rounded-lg border bg-card">
          <header className="border-b px-6 py-5">
            <p className="text-sm text-muted-foreground">{company.name}</p>
            <h2 className="mt-0.5 text-lg font-semibold">{title}</h2>
            <p className="text-sm text-muted-foreground">{subtitle}</p>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th scope="col" className="px-6 py-2.5 text-left font-medium">{t('reportsReportFrame.pos')}</th>
                  <th scope="col" className="w-40 px-3 py-2.5 text-right font-medium">{t('reportsReportFrame.des-2026-rp')}</th>
                  {compare === 'prior' && <th scope="col" className="w-40 px-6 py-2.5 text-right font-medium">{t('reportsReportFrame.nov-2026-rp')}</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) =>
                  r.kind === 'heading' ? (
                    <tr key={i}>
                      <th scope="rowgroup" colSpan={cols} className="px-6 pt-5 pb-1.5 text-left text-[13px] font-semibold">{r.label}</th>
                    </tr>
                  ) : (
                    <tr key={i} className={cn(r.kind === 'subtotal' && 'border-t', r.kind === 'total' && 'border-t-2 border-foreground/70 bg-muted/50')}>
                      <td className={cn('px-6 py-2', r.indent && 'pl-10', r.kind && r.kind !== 'item' && 'font-semibold')}>{r.label}</td>
                      <td className={cn('num px-3 py-2 text-right', r.kind && r.kind !== 'item' && 'font-semibold')}>{num(r.value ?? 0)}</td>
                      {compare === 'prior' && <td className="num px-6 py-2 text-right text-muted-foreground">0</td>}
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
          {note && <footer className="border-t px-6 py-4 text-xs leading-relaxed text-muted-foreground">{note}</footer>}
        </article>
      </NoDataYet>
    </>
  );
}
