'use client';

import { useRouter } from 'next/navigation';
import { Building2, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDemo } from '@/components/demo-context';
import { LinkButton, PageHeader, Pill } from '@/components/kit';
import { companies } from '@/lib/demo-data';
import { period } from '@/lib/format';

export default function CompaniesPage() {
  const { company, setCompanyId } = useDemo();
  const router = useRouter();
  return (
    <>
      <PageHeader title="Perusahaan" description="Perusahaan yang bisa Anda buka. Setiap perusahaan punya buku, anggota dan peran sendiri." actions={<LinkButton href="/onboarding">Tambah perusahaan</LinkButton>} />
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {companies.map((c) => {
          const active = c.id === company.id;
          return (
            <li key={c.id} className="flex flex-col rounded-lg border bg-card p-5">
              <div className="flex items-start gap-3">
                <div className="rounded-md border bg-background p-2"><Building2 className="size-5 text-muted-foreground" aria-hidden /></div>
                <div className="min-w-0 flex-1">
                  <h2 className="font-semibold">{c.name}</h2>
                  <p className="num text-sm text-muted-foreground">NPWP {c.npwp}</p>
                </div>
                {active && <Pill tone="accent"><Check className="size-3" aria-hidden /> Aktif</Pill>}
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
                <div><dt className="text-xs text-muted-foreground">Status pajak</dt><dd>{c.pkp.status === 'pkp' ? 'PKP' : 'Non-PKP'}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Kerangka</dt><dd>{c.framework}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Periode aktif</dt><dd>{period(c.activePeriod)}</dd></div>
              </dl>
              <div className="mt-5">
                <Button variant={active ? 'outline' : 'default'} className="h-9" onClick={() => { setCompanyId(c.id); router.push('/dashboard'); }}>
                  {active ? 'Buka dasbor' : 'Beralih ke perusahaan ini'}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
