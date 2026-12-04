'use client';

import type { ReactNode } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDemo } from '@/components/demo-context';
import { NoDataYet, PageHeader, SubNav } from '@/components/kit';
import { num } from '@/lib/format';
import { cn } from '@/lib/utils';

const nav = [
  { href: '/laporan/laba-rugi', label: 'Laba rugi' },
  { href: '/laporan/posisi-keuangan', label: 'Posisi keuangan' },
];

export type ReportRow = { label: string; value?: number; kind?: 'item' | 'subtotal' | 'total' | 'heading'; indent?: boolean };

function Framework() {
  return (
    <div role="radiogroup" aria-label="Kerangka pelaporan" className="inline-flex items-center rounded-md border bg-card p-0.5 text-sm">
      <span role="radio" aria-checked="true" tabIndex={0} className="rounded-[5px] bg-secondary px-3 py-1.5 font-medium">SAK EMKM</span>
      <span role="radio" aria-checked="false" aria-disabled="true" className="flex cursor-not-allowed items-center gap-2 px-3 py-1.5 text-muted-foreground">
        SAK EP <span className="rounded-full border px-1.5 text-[11px]">Segera hadir</span>
      </span>
    </div>
  );
}

export function ReportFrame({ title, subtitle, rows, note }: { title: string; subtitle: string; rows: ReportRow[]; note?: ReactNode }) {
  const { company, fakeSave } = useDemo();
  return (
    <>
      <PageHeader
        title="Laporan"
        description="Laporan keuangan dihitung dari entri yang sudah diposting. Tidak ada saldo tersimpan terpisah."
        actions={
          <>
            <Framework />
            <Button variant="outline" className="h-9" onClick={() => fakeSave(undefined, 'Di aplikasi sungguhan, PDF laporan akan diunduh.')}>
              <Download /> Unduh PDF
            </Button>
          </>
        }
      />
      <SubNav items={nav} />
      <NoDataYet>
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
                  <th scope="col" className="px-6 py-2.5 text-left font-medium">Pos</th>
                  <th scope="col" className="w-40 px-3 py-2.5 text-right font-medium">Des 2026 (Rp)</th>
                  <th scope="col" className="w-40 px-6 py-2.5 text-right font-medium">Komparatif (Rp)</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) =>
                  r.kind === 'heading' ? (
                    <tr key={i}>
                      <th scope="rowgroup" colSpan={3} className="px-6 pt-5 pb-1.5 text-left text-[13px] font-semibold">{r.label}</th>
                    </tr>
                  ) : (
                    <tr key={i} className={cn(r.kind === 'subtotal' && 'border-t', r.kind === 'total' && 'border-t-2 border-foreground/70 bg-muted/50')}>
                      <td className={cn('px-6 py-2', r.indent && 'pl-10', r.kind && r.kind !== 'item' && 'font-semibold')}>{r.label}</td>
                      <td className={cn('num px-3 py-2 text-right', r.kind && r.kind !== 'item' && 'font-semibold')}>{num(r.value ?? 0)}</td>
                      <td className="num px-6 py-2 text-right text-muted-foreground">0</td>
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
