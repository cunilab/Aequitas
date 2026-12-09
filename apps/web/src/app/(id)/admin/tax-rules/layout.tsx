import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';

export default async function TaxRulesLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations();

  return (
    <>
      <p className="mb-4 rounded-lg border border-dashed px-4 py-2 text-sm text-muted-foreground">{t('adminTaxRulesLayout.data-contoh-perubahan-aturan-pajak-belum-d')}</p>
      {children}
    </>
  );
}
