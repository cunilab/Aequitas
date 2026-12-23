'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Search, SearchX } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { EmptyState, PageHeader, Panel } from '@/components/kit';
import { useTranslations } from 'next-intl';

export default function HelpPage() {
  const t = useTranslations();
const GUIDES = [
  { title: t('help.setUpTheCompanyBooks'), href: '/onboarding' },
  { title: t('help.createTheFirstSalesInvoice'), href: '/sales/new' },
  { title: t('help.receivePaymentPph23Withheld'), href: '/payments/receive' },
  { title: t('help.reviewPpnBeforeFiling'), href: '/tax/vat' },
  { title: t('help.closeTheMonth'), href: '/period-close' },
];
const TERMS = [
  ['PKP', t('help.aPersonConfirmedDjpCollect')],
  [t('appShell.nonPkp'), t('help.aPersonWhoNotYet')],
  ['DPP', t('help.theVatBaseAmountMultiplied')],
  [t('taxVat.outputPpn'), t('help.ppnCollectedSaleDueTax')],
  [t('purchasesNew.inputPpn'), t('help.ppnPaidPurchaseCanCredited')],
  [t('invoiceDetail.fakturPajak'), t('help.proofPpnCollectedCreatedCoretax')],
  [t('tax.taxPoint'), t('help.whenPpnBecomesDueDate')],
  [t('help.taxPeriod'), t('help.oneCalendarMonthMonthlyPpn')],
  ['NPWP', t('help.taxIdentificationNumber16Digits')],
  ['NITKU', t('help.placeBusinessIdentityNumberStored')],
  [t('taxWithholdingSlips.withholdingSlip'), t('help.proofIncomeTaxExamplePph')],
  [t('tax.coretax'), t('help.theDjpTaxAdministrationSystem')],
  [t('onboarding.sakEmkm'), t('help.theAccountingStandardMicroSmall')],
  [t('dashboard.post'), t('help.enteringDraftGeneralLedgerPosted')],
  ['Tutup buku', t('help.lockingOneMonthSoNew')],
];

  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const rows = TERMS.filter(([t, d]) => !query || t.toLowerCase().includes(query) || d.toLowerCase().includes(query));
  return (
    <>
      <PageHeader title={t('help.help')} description={t('help.aShortGuideTaxAccounting')} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Panel title={t('help.glossary')} flush>
          <div className="border-b px-5 py-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <label htmlFor="search-term" className="sr-only">{t('help.searchTerms')}</label>
              <Input id="search-term" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('help.searchTermsForExampleDpp')} className="h-9 bg-card pl-8" />
            </div>
          </div>
          {rows.length === 0 ? (
            <EmptyState icon={SearchX} title={t('help.noTermWasFound')}>{t('help.tryAnotherWordContactSupport')}</EmptyState>
          ) : (
            <dl className="divide-y">
              {rows.map(([t, d]) => (
                <div key={t} className="grid gap-1 px-5 py-3.5 sm:grid-cols-[140px_1fr] sm:gap-4">
                  <dt className="text-sm font-semibold">{t}</dt>
                  <dd className="text-sm text-muted-foreground">{d}</dd>
                </div>
              ))}
            </dl>
          )}
        </Panel>
        <aside className="space-y-6">
          <Panel title={t('help.guide')} flush>
            <ul className="divide-y text-sm">
              {GUIDES.map((g) => (
                <li key={g.href}><Link prefetch={false} href={g.href} className="block px-5 py-3 hover:bg-muted/60 hover:underline">{g.title}</Link></li>
              ))}
            </ul>
          </Panel>
          <Panel title={t('help.confirmNeedHelp')}>
            <p className="text-sm text-muted-foreground">{t('help.aequitasNotTaxConsultantTax')}</p>
          </Panel>
        </aside>
      </div>
    </>
  );
}
