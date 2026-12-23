'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { LiveOrDemo } from '@/components/books-kit';
import { Notice, PageHeader } from '@/components/kit';
import { LedgerNav } from '../nav';
import { LiveOpenings } from './live';

function DemoOpenings() {
  const t = useTranslations();
  return (
    <>
      <PageHeader title={t('ledger.generalLedger')} description={t('booksOpening.intro')} />
      <LedgerNav />
      <Notice tone="info">
        {t('booksOpening.demoNotice')} <Link href="/onboarding" className="font-medium underline">{t('booksOpening.demoLink')}</Link>
      </Notice>
    </>
  );
}

export default function OpeningBalancesPage() {
  return <LiveOrDemo demo={<DemoOpenings />} live={(companyId) => <LiveOpenings companyId={companyId} />} />;
}
