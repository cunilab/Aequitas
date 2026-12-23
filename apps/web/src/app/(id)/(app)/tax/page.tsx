'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertTriangle, FileSearch } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState, NoDataYet, PageHeader, Panel } from '@/components/kit';
import { TaxNav } from './nav';
import { partyById, taxDocuments, type TaxDocument } from '@/lib/demo-data';
import { num, rp } from '@/lib/format';
import { cn } from '@/lib/utils';
import { CreditBadge, DjpBadge, ReportBadge, ReviewBadge } from './tracks';
import { taxKindLabel, uiText } from '@/i18n/labels';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const out = taxDocuments.filter((d) => d.kind === 'output_tax_invoice' && d.tracks.djp === 'djp_approved').reduce((s, d) => s + d.tax, 0);
const inCredit = taxDocuments.filter((d) => d.tracks.credit === 'creditable').reduce((s, d) => s + d.tax, 0);
const flagged = taxDocuments.filter((d) => d.flag);

export default function TaxPage() {
  const t = useTranslations();
const FILTERS: { id: string; label: string; match: (d: TaxDocument) => boolean }[] = [
  { id: 'all', label: t('audit.all'), match: () => true },
  { id: 'output', label: t('taxVat.outputFaktur'), match: (d) => d.kind === 'output_tax_invoice' },
  { id: 'input', label: t('invoiceDetail.inputFaktur'), match: (d) => d.kind === 'input_tax_invoice' },
  { id: 'withholding-slip', label: t('taxWithholdingSlips.withholdingSlip'), match: (d) => d.kind.startsWith('withholding_slip') },
  { id: 'batal', label: t('taxVat.voided'), match: (d) => d.tracks.djp === 'cancelled' },
];
  const fmt = useFormat();

  const [filter, setFilter] = useState('all');
  const rows = taxDocuments.filter(FILTERS.find((f) => f.id === filter)!.match);

  return (
    <>
      <PageHeader
        title={t('tax.tax')}
        phase={2}
        description={t('tax.taxDocumentsDecember2026Each')}
      />
      <TaxNav />
      <NoDataYet>
        <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Panel title={t('tax.ppnForDecember2026')}>
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">{t('tax.outputPpnDecemberTaxPoint')}</dt><dd className="num">{rp(out)}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">{t('tax.inputPpnCredited')}</dt><dd className="num">−{rp(inCredit)}</dd></div>
              <div className="flex justify-between gap-4 border-t pt-2.5 font-semibold"><dt>{t('tax.underpaidPaidOn30Dec')}</dt><dd className="num">{rp(out - inCredit)}</dd></div>
            </dl>
          </Panel>
          <Panel title={t('tax.needsActionCount', { count: flagged.length })} flush>
            <ul className="divide-y">
              {flagged.map((d) => (
                <li key={d.id} className="flex gap-3 px-5 py-3.5 text-sm">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                  <div>
                    <Link prefetch={false} href={`/tax/${d.id}`} className="num font-medium hover:underline">{d.id}</Link>
                    <p className="text-muted-foreground">{d.flag && uiText(t, d.flag)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        <div role="group" aria-label={t('tax.filterByDocumentType')} className="mb-4 inline-flex flex-wrap rounded-md border bg-card p-0.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn('rounded-[5px] px-3 py-1.5 text-sm text-muted-foreground', filter === f.id && 'bg-secondary font-medium text-foreground')}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="rounded-lg border bg-card">
          {rows.length === 0 ? (
            <EmptyState icon={FileSearch} title={t('tax.noDocumentsMatchThisFilter')}>
              {t('tax.taxDocumentsAppearHereAfter')} </EmptyState>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">{t('tax.document')}</TableHead>
                  <TableHead>{t('tax.party')}</TableHead>
                  <TableHead>{t('tax.taxPoint')}</TableHead>
                  <TableHead className="text-right">{t('tax.taxRp')}</TableHead>
                  <TableHead>{t('tax.review')}</TableHead>
                  <TableHead>{t('tax.coretax')}</TableHead>
                  <TableHead>{t('tax.credit')}</TableHead>
                  <TableHead className="pr-5">{t('tax.filing')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((d) => (
                  <TableRow key={d.id} className="relative">
                    <TableCell className="pl-5">
                      <Link prefetch={false} href={`/tax/${d.id}`} className="num font-medium after:absolute after:inset-0 hover:underline">{d.id}</Link>
                      <span className="block text-xs text-muted-foreground">{taxKindLabel(t, d.kind)}, {d.taxType}</span>
                    </TableCell>
                    <TableCell className="max-w-[22ch] truncate">{partyById(d.partyId)?.name}</TableCell>
                    <TableCell className="num text-muted-foreground">{fmt.date(d.taxPointDate)}</TableCell>
                    <TableCell className="num text-right font-medium">
                      {d.flag && <AlertTriangle className="mr-1.5 inline size-3.5 align-[-2px] text-warning" aria-label={t('tax.needsAFollowUp')} />}
                      {num(d.tax)}
                    </TableCell>
                    <TableCell><ReviewBadge doc={d} /></TableCell>
                    <TableCell><DjpBadge doc={d} /></TableCell>
                    <TableCell><CreditBadge doc={d} /></TableCell>
                    <TableCell className="pr-5"><ReportBadge doc={d} /></TableCell>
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
