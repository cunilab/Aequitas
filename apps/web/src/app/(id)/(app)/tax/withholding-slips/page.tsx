'use client';

import Link from 'next/link';
import { useState } from 'react';
import { FileSearch } from 'lucide-react';
import { EmptyState, NoDataYet, PageHeader, Segmented, SubNav } from '@/components/kit';
import { partyById, taxDocuments } from '@/lib/demo-data';
import { num, period } from '@/lib/format';
import { basisOf, CalculationBasis } from '@/components/rule-views';
import { taxNav } from '../nav';
import { DjpBadge, ReviewBadge } from '../tracks';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const slips = taxDocuments.filter((d) => d.kind.startsWith('withholding_slip'));
type Filter = 'all' | 'withholding_slip_issued' | 'withholding_slip_received';

export default function WithholdingPage() {
  const t = useTranslations();
  const fmt = useFormat();

  const [filter, setFilter] = useState<Filter>('all');
  const rows = slips.filter((d) => filter === 'all' || d.kind === filter);
  return (
    <>
      <PageHeader title={t('taxWithholdingSlips.bukti-potong')} phase={2} description={t('taxWithholdingSlips.bukti-potong-yang-kita-buat-kita-memotong-')}
        actions={<CalculationBasis title={t('taxWithholdingSlips.bukti-potong-masa-desember-2026')} items={[basisOf('pph23', 'PPh 23'), basisOf('pph21-ter', 'PPh 21 (angka dari bukti)'), basisOf('deposit-filing', 'Tenggat setor dan lapor', 'Akhir masa Desember 2026')]} />}
      />
      <SubNav items={taxNav} />
      <NoDataYet>
        <div className="mb-4">
          <Segmented
            label={t('taxWithholdingSlips.saring-bukti-potong')}
            value={filter}
            onChange={setFilter}
            options={[
              { id: 'all', label: t('audit.semua'), count: slips.length },
              { id: 'withholding_slip_issued', label: t('taxWithholdingSlips.kita-memotong-2'), count: slips.filter((d) => d.kind === 'withholding_slip_issued').length },
              { id: 'withholding_slip_received', label: t('taxWithholdingSlips.dipotong-pihak-lain'), count: slips.filter((d) => d.kind === 'withholding_slip_received').length },
            ]}
          />
        </div>
        <div className="rounded-lg border bg-card">
          {rows.length === 0 ? <EmptyState icon={FileSearch} title={t('taxWithholdingSlips.tidak-ada-bukti-potong')} /> : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2.5 pl-5 font-medium">{t('taxWithholdingSlips.dokumen')}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t('taxWithholdingSlips.pihak')}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t('taxWithholdingSlips.masa')}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t('taxWithholdingSlips.nomor-coretax')}</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">{t('taxWithholdingSlips.dasar-rp')}</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">{t('taxWithholdingSlips.pph-rp')}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t('taxWithholdingSlips.tinjauan')}</th>
                    <th scope="col" className="py-2.5 pr-5 font-medium">{t('taxWithholdingSlips.coretax')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((d) => (
                    <tr key={d.id} className="relative border-b last:border-b-0">
                      <td className="py-2.5 pl-5">
                        <Link href={`/tax/${d.id}`} className="num font-medium after:absolute after:inset-0 hover:underline">{d.id}</Link>
                        <span className="block text-xs text-muted-foreground">{d.taxType}, {d.kind === 'withholding_slip_issued' ? t('taxWithholdingSlips.kita-memotong') : 'diterima'}</span>
                      </td>
                      <td className="max-w-[24ch] truncate px-3">{partyById(d.partyId)?.name}</td>
                      <td className="px-3">{fmt.period(d.invoicePeriod)}</td>
                      <td className="num px-3">{d.coretaxNumber ?? '—'}</td>
                      <td className="num px-3 text-right">{num(d.dpp)}</td>
                      <td className="num px-3 text-right font-medium">{num(d.tax)}</td>
                      <td className="px-3"><ReviewBadge doc={d} /></td>
                      <td className="pr-5"><DjpBadge doc={d} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          {t('taxWithholdingSlips.pph-23-hanya-dipotong-bila-aturannya-dimua')} <Link href="/settings/tax" className="text-primary hover:underline">{t('taxWithholdingSlips.pajak-pkp')}</Link>{t('taxWithholdingSlips.pph-21-diambil-dari-angka-e-bupot-tidak-di')} </p>
      </NoDataYet>
    </>
  );
}
