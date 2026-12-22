'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Building2, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SubscriptionPill } from '@/components/account-views';
import { useDemo } from '@/components/demo-context';
import { useStore } from '@/lib/demo-store';
import { PageHeader, Pill } from '@/components/kit';
import { actorById, companies, type RoleId, type Subscription } from '@/lib/demo-data';
import { roleLabel } from '@/i18n/labels';
import { period } from '@/lib/format';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

/** A signed-in person's own companies. The company detail page is still sample data, so none links to it. */
function LiveCompanies() {
  const t = useTranslations();
  const { session, setCompanyId } = useDemo();
  const router = useRouter();
  const open = session?.company?.id;
  return (
    <>
      <PageHeader title={t('companies.company')} description={t('companies.companiesYouCanOpenEach')} />
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {(session?.companies ?? []).map((c) => (
          <li key={c.id} className="flex flex-col rounded-lg border bg-card p-5">
            <div className="flex items-start gap-3">
              <div className="rounded-md border bg-background p-2"><Building2 className="size-5 text-muted-foreground" aria-hidden /></div>
              <h2 className="min-w-0 flex-1 font-semibold break-words">{c.name}</h2>
              {c.id === open && <Pill tone="accent"><Check className="size-3" aria-hidden /> {t('companies.openNow')}</Pill>}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-xs text-muted-foreground">{t('companies.subscription')}</dt><dd className="mt-0.5"><SubscriptionPill state={c.status as Subscription} /></dd></div>
              <div><dt className="text-xs text-muted-foreground">{t('companies.yourRoles')}</dt><dd>{c.roles.map((id) => roleLabel(t, id as RoleId)).join(', ') || t('demoContext.noRole')}</dd></div>
            </dl>
            <div className="mt-5">
              <Button variant={c.id === open ? 'outline' : 'default'} className="h-9" onClick={() => (c.id === open ? router.push('/dashboard') : setCompanyId(c.id))}>
                {c.id === open ? t('companies.openTheDashboard') : t('companies.switchToThisCompany')}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function CompaniesPage() {
  const { live } = useDemo();
  return live ? <LiveCompanies /> : <DemoCompanies />;
}

function DemoCompanies() {
  const t = useTranslations();
  const fmt = useFormat();

  const { company, setCompanyId } = useDemo();
  const store = useStore();
  const router = useRouter();
  return (
    <>
      <PageHeader title={t('companies.company')} description={t('companies.companiesYouCanOpenEach')} />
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
                {active && <Pill tone="accent"><Check className="size-3" aria-hidden /> {t('companies.openNow')}</Pill>}
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                <div><dt className="text-xs text-muted-foreground">{t('companies.subscription')}</dt><dd className="mt-0.5"><SubscriptionPill state={store.sub[c.id]} /></dd></div>
                <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">{t('companies.businessOwner')}</dt><dd>{actorById(store.owner[c.id]).name}</dd></div>
                <div><dt className="text-xs text-muted-foreground">{t('companies.taxStatus')}</dt><dd>{c.pkp.status === 'pkp' ? 'PKP' : t('companies.nonPkp')}</dd></div>
                <div><dt className="text-xs text-muted-foreground">{t('companies.framework')}</dt><dd>{c.framework}</dd></div>
                <div><dt className="text-xs text-muted-foreground">{t('companies.activePeriod')}</dt><dd>{fmt.period(c.activePeriod)}</dd></div>
              </dl>
              <div className="mt-5 flex flex-wrap gap-2">
                <Link href={`/companies/${c.id}`} className="inline-flex h-9 items-center rounded-md border px-3.5 text-sm font-medium hover:bg-muted">{t('companies.companyDetails')}</Link>
                <Button variant={active ? 'outline' : 'default'} className="h-9" onClick={() => { setCompanyId(c.id); router.push('/dashboard'); }}>
                  {active ? t('companies.openTheDashboard') : t('companies.switchToThisCompany')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
