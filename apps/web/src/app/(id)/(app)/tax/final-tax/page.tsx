'use client';

import { Info } from 'lucide-react';
import { useDemo } from '@/components/demo-context';
import { EmptyState, GuardedButton, Notice, PageHeader, Panel, SubNav } from '@/components/kit';
import { basisOf, CalculationBasis } from '@/components/rule-views';
import { taxNav } from '../nav';

export default function FinalTaxPage() {
  const { company } = useDemo();
  return (
    <>
      <PageHeader title="PPh final 0,5%" phase={3} description="Kelayakan PPh final 0,5% (PP 55/2022 sebagaimana diubah PP 20/2026) dicatat per perusahaan dengan tanggal berlaku dan bukti. Tidak ada saklar umum."
        actions={<CalculationBasis title="PPh final 0,5%: tidak dihitung tanpa catatan kelayakan" items={[basisOf('final-umkm', 'PPh final UMKM')]} />}
      />
      <SubNav items={taxNav} />
      <div className="space-y-6">
        <Notice tone="info" icon={Info}>
          {company.name} tidak punya catatan kelayakan, jadi Aequitas tidak menghitung PPh final 0,5%. Pasal-pasal PP 20/2026 per bentuk usaha belum dimuat; fitur ini menyusul di Fase 3.
        </Notice>
        <Panel title="Catatan kelayakan" flush action={<GuardedButton allowed={{ ok: false, reason: 'Segera hadir di Fase 3.' }}>Tambah catatan</GuardedButton>}>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  {['Mulai', 'Berakhir', 'Rezim', 'Peredaran bruto', 'Bukti'].map((h) => <th key={h} scope="col" className="px-5 py-2.5 font-medium">{h}</th>)}
                </tr>
              </thead>
            </table>
          </div>
          <EmptyState title="Belum ada catatan kelayakan">Bila nanti tersedia, setiap catatan menyimpan masa berlaku, rezim, batas peredaran bruto dan dokumen bukti, lalu dicatat di jejak audit.</EmptyState>
        </Panel>
      </div>
    </>
  );
}
