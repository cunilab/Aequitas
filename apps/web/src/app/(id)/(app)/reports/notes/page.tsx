'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useDemo } from '@/components/demo-context';
import { GuardedButton, NoDataYet, PageHeader, SubNav } from '@/components/kit';
import { LiveOrDemo } from '@/components/books-kit';
import { balanceOf } from '@/lib/demo-data';
import { rp } from '@/lib/format';
import { NotBuilt } from '../live';
import { ExportButtons, Framework } from '../report-frame';
import { useTranslations } from 'next-intl';

export default function NotesPage() {
  const t = useTranslations();
  return <LiveOrDemo demo={<Sample />} live={() => <NotBuilt title={t('reportsReportFrame.notesCalk')} />} />;
}

function Sample() {
  const t = useTranslations();
const INITIAL = [
  { title: t('paymentsPaymentForm.kas'), text: t('reportsNotes.cashBalanceNote', { balance: rp(balanceOf('1-1010')) }) },
  { title: t('reportsOpenDocuments.accountsReceivable'), text: t('reportsNotes.receivableNote', { balance: rp(balanceOf('1-1020')) }) },
  { title: t('reportsNotes.eventsAfterTheReportingPeriod'), text: '' },
];

  const { company, can, fakeSave } = useDemo();
  const [notes, setNotes] = useState(INITIAL);
  const allowed = can('draft');

  return (
    <>
      <PageHeader title={t('reportsNotes.reports')} description={t('reportsNotes.notesFinancialStatementsBasisPreparation')} actions={<><Framework /><ExportButtons what={t('reportsNotes.exportName')} /></>} />
      <SubNav items={[
        { href: '/reports/financial-position', label: t('reportsReportFrame.financialPosition') },
        { href: '/reports/income-statement', label: t('reportsReportFrame.incomeStatement') },
        { href: '/reports/notes', label: t('reportsReportFrame.notesCalk') },
        { href: '/reports/open-documents', label: t('reportsReportFrame.openDocuments') },
      ]} />
      <NoDataYet>
        <article className="rounded-lg border bg-card">
          <header className="border-b px-6 py-5">
            <p className="text-sm text-muted-foreground">{company.name}</p>
            <h2 className="mt-0.5 text-lg font-semibold">{t('reportsNotes.notesToTheFinancialStatements')}</h2>
            <p className="text-sm text-muted-foreground">{t('reportsNotes.forPeriodEnded31December')}</p>
          </header>
          <div className="space-y-6 px-6 py-6 text-sm leading-relaxed">
            <section>
              <h3 className="font-semibold">{t('reportsNotes.section1GeneralInfo')}</h3>
              <p className="mt-1 text-muted-foreground">{company.name} {t('reportsNotes.isLimitedCompanyNpwp')} <span className="num">{company.npwp}</span>{t('reportsNotes.pkpRegisteredSuffix')}</p>
            </section>
            <section>
              <h3 className="font-semibold">{t('reportsNotes.section2BasisOfPreparation')}</h3>
              <p className="mt-1 text-muted-foreground">{t('reportsNotes.theFinancialStatementsPreparedUnder')}</p>
            </section>
            <section>
              <h3 className="font-semibold">{t('reportsNotes.section3AccountingPolicies')}</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
                <li>{t('reportsNotes.revenueRecognizedGoodsDeliveredService')}</li>
                <li>{t('reportsNotes.inventoryBasisNote')}</li>
                <li>{t('reportsNotes.outputPpnCreditableInputPpn')}</li>
                <li>{t('reportsNotes.currentYearProfitCalculatedRevenue')}</li>
              </ul>
            </section>
            <p className="rounded-md border border-dashed bg-background px-4 py-3 text-xs text-muted-foreground">{t('reportsNotes.sections13ComeCompany')}</p>
            {notes.map((n, i) => (
              <section key={i} className="space-y-1.5">
                <label htmlFor={`note-${i}`} className="block font-semibold">{i + 4}. {n.title}</label>
                <Textarea
                  id={`note-${i}`}
                  rows={3}
                  value={n.text}
                  disabled={!allowed.ok}
                  placeholder={t('reportsNotes.thereNoDisclosurePeriodYet')}
                  onChange={(e) => setNotes(notes.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                  className="bg-card"
                />
              </section>
            ))}
          </div>
          <footer className="flex flex-wrap items-start gap-3 border-t px-6 py-4">
            <GuardedButton allowed={allowed} onClick={() => fakeSave(undefined, t('reportsNotes.theDecember2026DisclosuresWill'))}>{t('reportsNotes.saveTheDisclosure')}</GuardedButton>
            {allowed.ok && <Button variant="outline" className="h-9" onClick={() => setNotes([...notes, { title: t('reportsNotes.otherDisclosures'), text: '' }])}><Plus /> {t('reportsNotes.addASection')}</Button>}
          </footer>
        </article>
      </NoDataYet>
    </>
  );
}
