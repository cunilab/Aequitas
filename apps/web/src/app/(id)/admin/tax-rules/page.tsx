'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PageHeader, Segmented, SubNav } from '@/components/kit';
import { CapabilityLabel, PhaseLabel } from '@/components/rule-views';
import { date } from '@/lib/format';
import { currentVersion, ruleFamilies, type RuleFamily } from '@/lib/tax-rules';
import { taxRulesNav } from './nav';

const GROUPS: RuleFamily['group'][] = ['PPN', 'PPh', 'Tenggat dan kalender', 'Referensi DJP', 'Pembukuan dan pelaporan'];

export default function TaxRuleLibraryPage() {
  const [group, setGroup] = useState<'all' | RuleFamily['group']>('all');
  const rows = ruleFamilies.filter((f) => group === 'all' || f.group === group);
  return (
    <>
      <PageHeader
        title="Pustaka aturan pajak"
        description="Satu pustaka untuk semua perusahaan. Setiap nilai adalah versi bertanggal dengan sumber hukum; perusahaan mewarisinya menurut tanggal berlaku. Fase menunjukkan kapan kalkulatornya dijalankan."
      />
      <SubNav items={taxRulesNav} />
      <div className="mb-4">
        <Segmented
          label="Saring kelompok aturan"
          value={group}
          onChange={setGroup}
          options={[{ id: 'all', label: 'Semua', count: ruleFamilies.length }, ...GROUPS.map((g) => ({ id: g, label: g, count: ruleFamilies.filter((f) => f.group === g).length }))]}
        />
      </div>
      <div className="relative overflow-x-auto rounded-lg border bg-card">
        <table className="w-full min-w-[1080px] text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2.5 pl-5 font-medium">Aturan</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Nilai saat ini</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Mulai berlaku</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Versi berikutnya</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Sumber</th>
              <th scope="col" className="py-2.5 pr-5 font-medium">Fase dan kemampuan</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((f) => {
              const v = currentVersion(f);
              return (
                <tr key={f.id} className="border-b align-top last:border-b-0 hover:bg-muted/40">
                  <td className="py-3 pl-5">
                    <Link href={`/admin/tax-rules/${f.id}`} className="font-medium hover:underline">{f.name}</Link>
                    <span className="block text-xs text-muted-foreground">{f.group}, v{v.v} dari {f.versions.length}</span>
                  </td>
                  <td className="max-w-[30ch] px-3 py-3">{v.summary}</td>
                  <td className="num px-3 py-3 whitespace-nowrap">{v.from ? date(v.from) : 'Sebelum riwayat'}</td>
                  <td className="max-w-[24ch] px-3 py-3">{f.next ? <><span className="num whitespace-nowrap text-primary">{date(f.next.from)}</span><span className="block text-xs text-muted-foreground">{f.next.summary}</span></> : <span className="text-muted-foreground">Tidak ada</span>}</td>
                  <td className="max-w-[22ch] px-3 py-3 text-muted-foreground">{v.source.label}</td>
                  <td className="py-3 pr-5">
                    <div className="flex flex-col items-start gap-1.5">
                      <PhaseLabel phase={f.phase} />
                      <CapabilityLabel family={f} />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Dihitung otomatis berarti kalkulator berversi menjalankan aturan. Dicatat sebagai bukti berarti angka dari dokumen resmi disimpan tanpa dihitung ulang. Belum dijadwalkan berarti belum ada komitmen fase.
      </p>
    </>
  );
}
