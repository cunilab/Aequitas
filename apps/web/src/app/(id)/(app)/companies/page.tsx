'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Building2, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SubscriptionPill } from '@/components/account-views';
import { useDemo } from '@/components/demo-context';
import { useStore } from '@/lib/demo-store';
import { PageHeader, Pill } from '@/components/kit';
import { actorById, companies } from '@/lib/demo-data';
import { period } from '@/lib/format';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

export default function CompaniesPage() {
  const t = useTranslations();
  const fmt = useFormat();

  const { company, setCompanyId } = useDemo();
  const store = useStore();
  const router = useRouter();
  return (
    <>
      <PageHeader title={t('companies.perusahaan')} description={t('companies.perusahaan-yang-bisa-anda-buka-setiap-peru')} />
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {companies.map((c) => {
          const active = c.id === company.id;
          return (
            <li key={c.id} className="flex flex-col rounded-lg border bg-card p-5">
              <div className="flex items-start gap-3">
                <div className="rounded-md border bg-background p-2"><Building2 className="size-5 text-muted-foreground" aria-hidden /></div>
                <div className="min-w-0 flex-1">
                  <h2 className="font-semibold"><Link href={`/companies/${c.id}`} className="hover:underline">{c.name}</Link></h2>
                  <p className="num text-sm text-muted-foreground">NPWP {c.npwp}</p>
                </div>
                {active && <Pill tone="accent"><Check className="size-3" aria-hidden /> {t('companies.sedang-dibuka')}</Pill>}
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                <div><dt className="text-xs text-muted-foreground">{t('companies.langganan')}</dt><dd className="mt-0.5"><SubscriptionPill state={store.sub[c.id]} /></dd></div>
                <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">{t('companies.pemilik-bisnis')}</dt><dd>{actorById(store.owner[c.id]).name}</dd></div>
                <div><dt className="text-xs text-muted-foreground">{t('companies.status-pajak')}</dt><dd>{c.pkp.status === 'pkp' ? 'PKP' : t('companies.non-pkp')}</dd></div>
                <div><dt className="text-xs text-muted-foreground">{t('companies.kerangka')}</dt><dd>{c.framework}</dd></div>
                <div><dt className="text-xs text-muted-foreground">{t('companies.periode-aktif')}</dt><dd>{fmt.period(c.activePeriod)}</dd></div>
              </dl>
              <div className="mt-5 flex flex-wrap gap-2">
                <Link href={`/companies/${c.id}`} className="inline-flex h-9 items-center rounded-md border px-3.5 text-sm font-medium hover:bg-muted">{t('companies.detail-perusahaan')}</Link>
                <Button variant={active ? 'outline' : 'default'} className="h-9" onClick={() => { setCompanyId(c.id); router.push('/dashboard'); }}>
                  {active ? t('companies.buka-dasbor') : t('companies.beralih-ke-perusahaan-ini')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
