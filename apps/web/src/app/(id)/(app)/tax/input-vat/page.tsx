'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Inbox } from 'lucide-react';
import { useDemo } from '@/components/demo-context';
import { EmptyState, GuardedButton, NoDataYet, PageHeader, Panel, Segmented, SubNav } from '@/components/kit';
import { partyById, taxDocuments, type CreditTrack } from '@/lib/demo-data';
import { date, num, period } from '@/lib/format';
import { basisOf, CalculationBasis } from '@/components/rule-views';
import { taxNav } from '../nav';
import { CreditBadge, DjpBadge } from '../tracks';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const docs = taxDocuments.filter((d) => d.kind === 'input_tax_invoice');
// shortcut: 3-period credit window shown as a reminder only; the PRD has not loaded the rule (prd 385).
const lastCreditPeriod = (period: string) => {
  const [y, m] = period.split('-').map(Number);
  const t = y * 12 + (m - 1) + 3;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};

export default function InputVatQueuePage() {
  const t = useTranslations();
  const fmt = useFormat();

  const { can, fakeSave } = useDemo();
  const [tab, setTab] = useState<CreditTrack>('pending');
  const rows = docs.filter((d) => (d.tracks.credit ?? 'pending') === tab);
  return (
    <>
      <PageHeader title={t('taxInputVat.inputVatQueue')} phase={2} description={t('taxInputVat.ppnFakturDjpHasNot')}
        actions={<CalculationBasis title={t('taxInputVat.inputVatQueue')} items={[basisOf('input-vat-credit', 'Batas pengkreditan', t('taxIdTaxDetail.invoicePeriod')), basisOf('vat-ordinary', 'DPP dan PPN masukan', 'Titik pajak penjual')]} />}
      />
      <SubNav items={taxNav} />
      <NoDataYet>
        <div className="mb-4">
          <Segmented
            label={t('taxInputVat.filterByCreditStatus')}
            value={tab}
            onChange={setTab}
            options={[
              { id: 'pending', label: t('adminRequests.waiting'), count: docs.filter((d) => (d.tracks.credit ?? 'pending') === 'pending').length },
              { id: 'creditable', label: t('taxTracks.creditable'), count: docs.filter((d) => d.tracks.credit === 'creditable').length },
              { id: 'non_creditable', label: t('taxTracks.notCreditable'), count: docs.filter((d) => d.tracks.credit === 'non_creditable').length },
            ]}
          />
        </div>
        <div className="rounded-lg border bg-card">
          {rows.length === 0 ? (
            <EmptyState icon={Inbox} title={tab === 'pending' ? t('taxInputVat.thereNoInputPpnHold') : t('taxInputVat.noInvoicesHaveThisStatus')}>
              {tab === 'pending'
                ? t('taxInputVat.everyDecemberInputFakturHas')
                : t('taxInputVat.anInvoiceMarkedNotCreditable')}
            </EmptyState>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2.5 pl-5 font-medium">{t('taxInputVat.invoice')}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t('taxInputVat.seller')}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t('taxInputVat.invoiceDate')}</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">{t('taxInputVat.ppnRp')}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t('taxInputVat.coretax')}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t('taxInputVat.credit')}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t('taxInputVat.creditedIn')}</th>
                    <th scope="col" className="py-2.5 pr-5 font-medium">{t('taxInputVat.creditLimit')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((d) => (
                    <tr key={d.id} className="border-b last:border-b-0">
                      <td className="py-2.5 pl-5"><Link href={`/tax/${d.id}`} className="num font-medium hover:underline">{d.id}</Link></td>
                      <td className="max-w-[22ch] truncate px-3">{partyById(d.partyId)?.name}</td>
                      <td className="num px-3 text-muted-foreground">{d.taxInvoiceDate ? fmt.date(d.taxInvoiceDate) : '—'}</td>
                      <td className="num px-3 text-right font-medium">{num(d.tax)}</td>
                      <td className="px-3"><DjpBadge doc={d} /></td>
                      <td className="px-3"><CreditBadge doc={d} /></td>
                      <td className="px-3">{d.tracks.credit === 'creditable' ? fmt.period(d.invoicePeriod) : '—'}</td>
                      <td className="num pr-5 text-muted-foreground">{fmt.period(lastCreditPeriod(d.invoicePeriod))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">{t('taxInputVat.aReminderThreePeriodsAfter')}</p>

        <Panel title={t('taxInputVat.creditApproval')} className="mt-6" description={t('taxInputVat.movesPpnDeferredAccountInput')}>
          <div className="flex flex-wrap items-start gap-3">
            <GuardedButton allowed={can('draft').ok ? { ok: false, reason: t('taxInputVat.thereNoHeldInvoicesApprove') } : can('draft')} onClick={() => fakeSave()}>{t('taxInputVat.prepareTheTransfer')}</GuardedButton>
          </div>
        </Panel>
      </NoDataYet>
    </>
  );
}
