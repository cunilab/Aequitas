'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PageHeader, Segmented, SubNav } from '@/components/kit';
import { CapabilityLabel, PhaseLabel } from '@/components/rule-views';
import { date } from '@/lib/format';
import { currentVersion, ruleFamilies, type RuleFamily } from '@/lib/tax-rules';
import { taxRulesNav } from './nav';
import { useFormat } from '@/i18n/format-hook';
import { groupLabel, uiText } from '@/i18n/labels';
import { useTranslations } from 'next-intl';

const GROUPS: RuleFamily['group'][] = ['PPN', 'PPh', 'Tenggat dan kalender', 'Referensi DJP', 'Pembukuan dan pelaporan'];

export default function TaxRuleLibraryPage() {
  const t = useTranslations();
  const fmt = useFormat();

  const [group, setGroup] = useState<'all' | RuleFamily['group']>('all');
  const rows = ruleFamilies.filter((f) => group === 'all' || f.group === group);
  return (
    <>
      <PageHeader
        title={t('adminTaxRules.pustaka-aturan-pajak')}
        description={t('adminTaxRules.satu-pustaka-untuk-semua-perusahaan-setiap')}
      />
      <SubNav items={taxRulesNav} />
      <div className="mb-4">
        <Segmented
          label={t('adminTaxRules.saring-kelompok-aturan')}
          value={group}
          onChange={setGroup}
          options={[{ id: 'all', label: t('audit.semua'), count: ruleFamilies.length }, ...GROUPS.map((g) => ({ id: g, label: groupLabel(t, g), count: ruleFamilies.filter((f) => f.group === g).length }))]}
        />
      </div>
      <div className="relative overflow-x-auto rounded-lg border bg-card">
        <table className="w-full min-w-[1080px] text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2.5 pl-5 font-medium">{t('adminTaxRules.aturan')}</th>
              <th scope="col" className="px-3 py-2.5 font-medium">{t('adminTaxRules.nilai-saat-ini')}</th>
              <th scope="col" className="px-3 py-2.5 font-medium">{t('adminTaxRules.mulai-berlaku')}</th>
              <th scope="col" className="px-3 py-2.5 font-medium">{t('adminTaxRules.versi-berikutnya')}</th>
              <th scope="col" className="px-3 py-2.5 font-medium">{t('adminTaxRules.sumber')}</th>
              <th scope="col" className="py-2.5 pr-5 font-medium">{t('adminTaxRules.fase-dan-kemampuan')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((f) => {
              const v = currentVersion(f);
              return (
                <tr key={f.id} className="border-b align-top last:border-b-0 hover:bg-muted/40">
                  <td className="py-3 pl-5">
                    <Link href={`/admin/tax-rules/${f.id}`} className="font-medium hover:underline">{f.name}</Link>
                    <span className="block text-xs text-muted-foreground">{groupLabel(t, f.group)}{t('adminTaxRules.v')}{v.v} {t('adminTaxRules.dari')} {f.versions.length}</span>
                  </td>
                  <td className="max-w-[30ch] px-3 py-3">{v.summary}</td>
                  <td className="num px-3 py-3 whitespace-nowrap">{v.from ? fmt.date(v.from) : t('adminTaxRules.sebelum-riwayat')}</td>
                  <td className="max-w-[24ch] px-3 py-3">{f.next ? <><span className="num whitespace-nowrap text-primary">{fmt.date(f.next.from)}</span><span className="block text-xs text-muted-foreground">{uiText(t, f.next.summary)}</span></> : <span className="text-muted-foreground">{t('adminTaxRules.tidak-ada')}</span>}</td>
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
        {t('adminTaxRules.dihitung-otomatis-berarti-kalkulator-berve')} </p>
    </>
  );
}
