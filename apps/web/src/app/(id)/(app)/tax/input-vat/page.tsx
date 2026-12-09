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
      <PageHeader title={t('taxInputVat.antrean-ppn-masukan')} phase={2} description={t('taxInputVat.ppn-dari-faktur-yang-belum-disetujui-djp-a')}
        actions={<CalculationBasis title={t('taxInputVat.antrean-ppn-masukan')} items={[basisOf('input-vat-credit', 'Batas pengkreditan', t('taxIdTaxDetail.masa-faktur')), basisOf('vat-ordinary', 'DPP dan PPN masukan', 'Titik pajak penjual')]} />}
      />
      <SubNav items={taxNav} />
      <NoDataYet>
        <div className="mb-4">
          <Segmented
            label={t('taxInputVat.saring-status-pengkreditan')}
            value={tab}
            onChange={setTab}
            options={[
              { id: 'pending', label: t('adminRequests.menunggu'), count: docs.filter((d) => (d.tracks.credit ?? 'pending') === 'pending').length },
              { id: 'creditable', label: t('taxTracks.dapat-dikreditkan'), count: docs.filter((d) => d.tracks.credit === 'creditable').length },
              { id: 'non_creditable', label: t('taxTracks.tidak-dapat-dikreditkan'), count: docs.filter((d) => d.tracks.credit === 'non_creditable').length },
            ]}
          />
        </div>
        <div className="rounded-lg border bg-card">
          {rows.length === 0 ? (
            <EmptyState icon={Inbox} title={tab === 'pending' ? t('taxInputVat.tidak-ada-ppn-masukan-yang-tertahan') : t('taxInputVat.tidak-ada-faktur-pada-status-ini')}>
              {tab === 'pending'
                ? t('taxInputVat.semua-faktur-masukan-desember-sudah-disetu')
                : t('taxInputVat.faktur-yang-ditandai-tidak-dapat-dikreditk')}
            </EmptyState>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2.5 pl-5 font-medium">{t('taxInputVat.faktur')}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t('taxInputVat.penjual')}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t('taxInputVat.tanggal-faktur')}</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">{t('taxInputVat.ppn-rp')}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t('taxInputVat.coretax')}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t('taxInputVat.kredit')}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t('taxInputVat.dikreditkan-di')}</th>
                    <th scope="col" className="py-2.5 pr-5 font-medium">{t('taxInputVat.batas-kredit')}</th>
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
        <p className="mt-3 text-xs text-muted-foreground">{t('taxInputVat.pengingat-tiga-masa-setelah-masa-faktur-at')}</p>

        <Panel title={t('taxInputVat.persetujuan-pengkreditan')} className="mt-6" description={t('taxInputVat.memindahkan-ppn-dari-akun-ditangguhkan-ke-')}>
          <div className="flex flex-wrap items-start gap-3">
            <GuardedButton allowed={can('draft').ok ? { ok: false, reason: t('taxInputVat.tidak-ada-faktur-tertahan-untuk-disetujui') } : can('draft')} onClick={() => fakeSave()}>{t('taxInputVat.siapkan-pemindahan')}</GuardedButton>
          </div>
        </Panel>
      </NoDataYet>
    </>
  );
}
