import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { getTranslations } from 'next-intl/server';

export default async function NotFound() {
  const t = await getTranslations();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <p className="num text-sm text-muted-foreground">404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">{t('notFound.halaman-tidak-ditemukan')}</h1>
      <p className="mt-2 max-w-[46ch] text-sm text-muted-foreground">
        {t('notFound.alamat-ini-tidak-ada-atau-entri-yang-anda-')} </p>
      <Link href="/dashboard" className={buttonVariants({ className: 'mt-6 h-9 px-3.5' })}>
        {t('notFound.kembali-ke-dasbor')} </Link>
    </main>
  );
}
