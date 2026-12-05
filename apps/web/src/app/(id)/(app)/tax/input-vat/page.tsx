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

const docs = taxDocuments.filter((d) => d.kind === 'input_tax_invoice');
// shortcut: 3-period credit window shown as a reminder only; the PRD has not loaded the rule (prd 385).
const lastCreditPeriod = (period: string) => {
  const [y, m] = period.split('-').map(Number);
  const t = y * 12 + (m - 1) + 3;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};

export default function InputVatQueuePage() {
  const { can, fakeSave } = useDemo();
  const [tab, setTab] = useState<CreditTrack>('pending');
  const rows = docs.filter((d) => (d.tracks.credit ?? 'pending') === tab);
  return (
    <>
      <PageHeader title="Antrean PPN masukan" phase={2} description="PPN dari faktur yang belum disetujui DJP atau belum ditinjau ditahan di akun PPN masukan ditangguhkan, dan tidak ikut setoran."
        actions={<CalculationBasis title="Antrean PPN masukan" items={[basisOf('input-vat-credit', 'Batas pengkreditan', 'Masa faktur'), basisOf('vat-ordinary', 'DPP dan PPN masukan', 'Titik pajak penjual')]} />}
      />
      <SubNav items={taxNav} />
      <NoDataYet>
        <div className="mb-4">
          <Segmented
            label="Saring status pengkreditan"
            value={tab}
            onChange={setTab}
            options={[
              { id: 'pending', label: 'Menunggu', count: docs.filter((d) => (d.tracks.credit ?? 'pending') === 'pending').length },
              { id: 'creditable', label: 'Dapat dikreditkan', count: docs.filter((d) => d.tracks.credit === 'creditable').length },
              { id: 'non_creditable', label: 'Tidak dapat dikreditkan', count: docs.filter((d) => d.tracks.credit === 'non_creditable').length },
            ]}
          />
        </div>
        <div className="rounded-lg border bg-card">
          {rows.length === 0 ? (
            <EmptyState icon={Inbox} title={tab === 'pending' ? 'Tidak ada PPN masukan yang tertahan' : 'Tidak ada faktur pada status ini'}>
              {tab === 'pending'
                ? 'Semua faktur masukan Desember sudah disetujui DJP dan ditinjau. Faktur baru yang belum disetujui akan muncul di sini; Penyusun menyiapkan pemindahan, Peninjau memposting persetujuannya.'
                : 'Faktur yang ditandai tidak dapat dikreditkan tetap tercatat sebagai bagian dari biaya.'}
            </EmptyState>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2.5 pl-5 font-medium">Faktur</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Penjual</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Tanggal faktur</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">PPN (Rp)</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Coretax</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Kredit</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Dikreditkan di</th>
                    <th scope="col" className="py-2.5 pr-5 font-medium">Batas kredit*</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((d) => (
                    <tr key={d.id} className="border-b last:border-b-0">
                      <td className="py-2.5 pl-5"><Link href={`/tax/${d.id}`} className="num font-medium hover:underline">{d.id}</Link></td>
                      <td className="max-w-[22ch] truncate px-3">{partyById(d.partyId)?.name}</td>
                      <td className="num px-3 text-muted-foreground">{d.taxInvoiceDate ? date(d.taxInvoiceDate) : '—'}</td>
                      <td className="num px-3 text-right font-medium">{num(d.tax)}</td>
                      <td className="px-3"><DjpBadge doc={d} /></td>
                      <td className="px-3"><CreditBadge doc={d} /></td>
                      <td className="px-3">{d.tracks.credit === 'creditable' ? period(d.invoicePeriod) : '—'}</td>
                      <td className="num pr-5 text-muted-foreground">{period(lastCreditPeriod(d.invoicePeriod))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">* Pengingat tiga masa setelah masa faktur. Aturan batas pengkreditan belum dimuat sebagai aturan pajak, jadi tidak memblokir apa pun.</p>

        <Panel title="Persetujuan pengkreditan" className="mt-6" description="Memindahkan PPN dari akun ditangguhkan ke PPN masukan. Disiapkan Penyusun, diposting Peninjau.">
          <div className="flex flex-wrap items-start gap-3">
            <GuardedButton allowed={can('draft').ok ? { ok: false, reason: 'Tidak ada faktur tertahan untuk disetujui.' } : can('draft')} onClick={() => fakeSave()}>Siapkan pemindahan</GuardedButton>
          </div>
        </Panel>
      </NoDataYet>
    </>
  );
}
