'use client';

import Link from 'next/link';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { fakeAdminSave } from '@/components/admin-shell';
import { Button } from '@/components/ui/button';
import { Facts, Notice, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { date, dateTime } from '@/lib/format';
import { djpImport as d, importHistory } from '@/lib/tax-rules';
import { taxRulesNav } from '../nav';
import { useFormat } from '@/i18n/format-hook';
import { uiText } from '@/i18n/labels';
import { useTranslations } from 'next-intl';

export default function DjpImportPage() {
  const t = useTranslations();
  const fmt = useFormat();

  return (
    <>
      <PageHeader
        title={t('adminTaxRulesImports.importADjpReference')}
        description={t('adminTaxRulesImports.officialDjpFilesTransactionCodes')}
      />
      <SubNav items={taxRulesNav} />
      <div className="space-y-6">
        <Panel
          title={t('adminTaxRulesImports.latestImportTablenameScheduledEffectivedate', { tableName: d.table, effectiveDate: fmt.date(d.from) })}
          description={t('adminTaxRulesImports.demoExampleReviewedNadiaPutri')}
          action={<Button className="h-9" onClick={() => fakeAdminSave(t('adminTaxRulesImports.inRealAppDjpFile'))}><Upload aria-hidden /> {t('adminTaxRulesImports.uploadADjpFile')}</Button>}
        >
          <Facts
            className="mb-5"
            items={[
              { label: t('adminTaxRulesImports.file'), value: <span className="flex items-center gap-1.5"><FileSpreadsheet className="size-4 text-muted-foreground" aria-hidden />{d.file}</span> },
              { label: t('adminTaxRulesImports.takenFromDjp'), value: <span className="num">{fmt.dateTime(d.retrieved)}</span> },
              { label: 'SHA-256', value: <span className="num">{d.sha256}</span> },
              { label: t('adminTaxRulesImports.previousRelease'), value: d.previous },
              { label: t('adminTaxRules.effectiveFrom'), value: <span className="num">{fmt.date(d.from)}</span> },
              { label: t('adminTaxRulesImports.review'), value: t('adminTaxRulesImports.theLayoutRecognizedThereNo') },
            ]}
          />
          <div className="relative overflow-x-auto rounded-md border">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pl-4 font-medium">{t('adminTaxRulesImports.change')}</th>
                  <th scope="col" className="px-3 py-2 font-medium">{t('adminTaxRulesImports.code')}</th>
                  <th scope="col" className="px-3 py-2 font-medium">{t('adminTaxRulesImports.label')}</th>
                  <th scope="col" className="py-2 pr-4 font-medium">{t('adminTaxRulesImports.note')}</th>
                </tr>
              </thead>
              <tbody>
                {d.added.map((a) => (
                  <tr key={a.code} className="border-b">
                    <td className="py-2.5 pl-4"><Pill tone="accent">{t('adminTaxRulesImports.added')}</Pill></td>
                    <td className="num px-3">{a.code}</td>
                    <td className="px-3">{a.label}</td>
                    <td className="pr-4 text-muted-foreground">{t('adminTaxRulesImports.availableForInvoicesUploadedFrom')} {fmt.date(d.from)}</td>
                  </tr>
                ))}
                {d.changed.map((c) => (
                  <tr key={c.code} className="border-b">
                    <td className="py-2.5 pl-4"><Pill>{t('adminTaxRulesImports.changed')}</Pill></td>
                    <td className="num px-3">{c.code}</td>
                    <td className="px-3"><del className="text-muted-foreground">{c.from}</del> <span aria-label="menjadi">→</span> {c.to}</td>
                    <td className="pr-4 text-muted-foreground">{t('adminTaxRulesImports.theOldLabelStaysIssued')}</td>
                  </tr>
                ))}
                {d.withdrawn.map((w) => (
                  <tr key={w.code}>
                    <td className="py-2.5 pl-4"><Pill tone="warning">{t('adminTaxRulesImports.withdrawn')}</Pill></td>
                    <td className="num px-3">{w.code}</td>
                    <td className="px-3">{w.label}</td>
                    <td className="pr-4 text-muted-foreground">{t('adminTaxRulesImports.used')} {w.usedBy} {t('adminTaxRulesImports.draftsSomeCompaniesStaysOld')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Notice tone="info" className="mt-4">
            {t('adminTaxRulesImports.lineCount3435One')} {d.withdrawn[0].code} {t('adminTaxRulesImports.haveReceivedTaxRulesChanged')} <Link href="/admin/tax-rules/djp-unit-codes" className="font-medium underline underline-offset-2">{t('adminTaxRulesImports.djpUnitOfMeasure')}</Link> {t('adminTaxRulesImports.inTheLibrary')} </Notice>
        </Panel>

        <Panel title={t('adminTaxRulesImports.importHistory')} flush>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2.5 pl-5 font-medium">{t('adminTaxRulesImports.uploaded')}</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">{t('adminTaxRulesImports.table')}</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">{t('adminTaxRulesImports.file')}</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">{t('adminTaxRulesImports.difference')}</th>
                  <th scope="col" className="py-2.5 pr-5 font-medium">{t('adminTaxRulesImports.status')}</th>
                </tr>
              </thead>
              <tbody>
                {importHistory.map((h) => (
                  <tr key={h.at + h.table} className="border-b last:border-b-0">
                    <td className="num py-2.5 pl-5">{fmt.dateTime(h.at)}</td>
                    <td className="px-3">{h.table}</td>
                    <td className="px-3 text-muted-foreground">{h.file}</td>
                    <td className="px-3">{uiText(t, h.result)}</td>
                    <td className="pr-5">{uiText(t, h.state)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </>
  );
}
