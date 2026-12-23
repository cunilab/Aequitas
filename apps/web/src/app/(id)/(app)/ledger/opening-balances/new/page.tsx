'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { LiveOrDemo } from '@/components/books-kit';
import { Notice, PageHeader } from '@/components/kit';
import { LiveOpeningForm } from '../form';

function DemoNewOpening() {
  const t = useTranslations();
  return (
    <>
      <PageHeader title={t('booksOpening.newTitle')} back={{ href: '/ledger/opening-balances', label: t('booksOpening.tab') }} />
      <Notice tone="info">
        {t('booksOpening.demoNotice')} <Link href="/onboarding" className="font-medium underline">{t('booksOpening.demoLink')}</Link>
      </Notice>
    </>
  );
}

export default function NewOpeningPage() {
  return <LiveOrDemo demo={<DemoNewOpening />} live={(companyId) => <LiveOpeningForm companyId={companyId} />} />;
}
