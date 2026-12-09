import type { ReactNode } from 'react';

export default function TaxRulesLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <p className="mb-4 rounded-lg border border-dashed px-4 py-2 text-sm text-muted-foreground">Data contoh. Perubahan aturan pajak belum disimpan.</p>
      {children}
    </>
  );
}
