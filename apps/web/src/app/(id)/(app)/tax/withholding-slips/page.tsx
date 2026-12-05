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

const slips = taxDocuments.filter((d) => d.kind.startsWith('withholding-slip'));
type Filter = 'all' | 'withholding_slip_issued' | 'withholding_slip_received';

export default function WithholdingPage() {
  const [filter, setFilter] = useState<Filter>('all');
  const rows = slips.filter((d) => filter === 'all' || d.kind === filter);
  return (
    <>
      <PageHeader title="Bukti potong" phase={2} description="Bukti potong yang kita buat (kita memotong) dan yang kita terima (pelanggan memotong). Nomor bukti potong selalu dicatat dari Coretax."
        actions={<CalculationBasis title="Bukti potong masa Desember 2026" items={[basisOf('pph23', 'PPh 23'), basisOf('pph21-ter', 'PPh 21 (angka dari bukti)'), basisOf('deposit-filing', 'Tenggat setor dan lapor', 'Akhir masa Desember 2026')]} />}
      />
      <SubNav items={taxNav} />
      <NoDataYet>
        <div className="mb-4">
          <Segmented
            label="Saring bukti potong"
            value={filter}
            onChange={setFilter}
            options={[
              { id: 'all', label: 'Semua', count: slips.length },
              { id: 'withholding_slip_issued', label: 'Kita memotong', count: slips.filter((d) => d.kind === 'withholding_slip_issued').length },
              { id: 'withholding_slip_received', label: 'Dipotong pihak lain', count: slips.filter((d) => d.kind === 'withholding_slip_received').length },
            ]}
          />
        </div>
        <div className="rounded-lg border bg-card">
          {rows.length === 0 ? <EmptyState icon={FileSearch} title="Tidak ada bukti potong" /> : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2.5 pl-5 font-medium">Dokumen</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Pihak</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Masa</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Nomor Coretax</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Dasar (Rp)</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">PPh (Rp)</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Tinjauan</th>
                    <th scope="col" className="py-2.5 pr-5 font-medium">Coretax</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((d) => (
                    <tr key={d.id} className="relative border-b last:border-b-0">
                      <td className="py-2.5 pl-5">
                        <Link href={`/tax/${d.id}`} className="num font-medium after:absolute after:inset-0 hover:underline">{d.id}</Link>
                        <span className="block text-xs text-muted-foreground">{d.taxType}, {d.kind === 'withholding_slip_issued' ? 'kita memotong' : 'diterima'}</span>
                      </td>
                      <td className="max-w-[24ch] truncate px-3">{partyById(d.partyId)?.name}</td>
                      <td className="px-3">{period(d.invoicePeriod)}</td>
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
          PPh 23 hanya dipotong bila aturannya dimuat (lihat <Link href="/settings/tax" className="text-primary hover:underline">Pajak & PKP</Link>). PPh 21 diambil dari angka e-Bupot, tidak dihitung ulang.
        </p>
      </NoDataYet>
    </>
  );
}
