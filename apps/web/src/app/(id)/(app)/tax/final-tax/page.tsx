'use client';

import { Info } from 'lucide-react';
import { useDemo } from '@/components/demo-context';
import { EmptyState, GuardedButton, Notice, PageHeader, Panel, SubNav } from '@/components/kit';
import { basisOf, CalculationBasis } from '@/components/rule-views';
import { taxNav } from '../nav';
import { useTranslations } from 'next-intl';

export default function FinalTaxPage() {
  const t = useTranslations();

  const { company } = useDemo();
  return (
    <>
      <PageHeader title={t('taxFinalTax.pph-final-0-5')} phase={3} description={t('taxFinalTax.kelayakan-pph-final-0-5-pp-55-2022-sebagai')}
        actions={<CalculationBasis title={t('taxFinalTax.pph-final-0-5-tidak-dihitung-tanpa-catatan')} items={[basisOf('final-umkm', 'PPh final UMKM')]} />}
      />
      <SubNav items={taxNav} />
      <div className="space-y-6">
        <Notice tone="info" icon={Info}>
          {company.name} {t('taxFinalTax.tidak-punya-catatan-kelayakan-jadi-aequita')} </Notice>
        <Panel title={t('taxFinalTax.catatan-kelayakan')} flush action={<GuardedButton allowed={{ ok: false, reason: 'Segera hadir di Fase 3.' }}>{t('taxFinalTax.tambah-catatan')}</GuardedButton>}>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  {[t('taxFinalTax.mulai'), t('taxFinalTax.berakhir'), t('taxFinalTax.rezim'), t('taxFinalTax.peredaran-bruto'), t('taxFinalTax.bukti')].map((h) => <th key={h} scope="col" className="px-5 py-2.5 font-medium">{h}</th>)}
                </tr>
              </thead>
            </table>
          </div>
          <EmptyState title={t('taxFinalTax.belum-ada-catatan-kelayakan')}>{t('taxFinalTax.bila-nanti-tersedia-setiap-catatan-menyimp')}</EmptyState>
        </Panel>
      </div>
    </>
  );
}
