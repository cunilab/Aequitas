'use client';

import Link from 'next/link';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { fakeAdminSave } from '@/components/admin-shell';
import { Button } from '@/components/ui/button';
import { Facts, Notice, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { date, dateTime } from '@/lib/format';
import { djpImport as d, importHistory } from '@/lib/tax-rules';
import { taxRulesNav } from '../nav';
import { useFormat } from '@/i18n/format-hook';
import { uiText } from '@/i18n/labels';
import { useTranslations } from 'next-intl';

export default function DjpImportPage() {
  const t = useTranslations();
  const fmt = useFormat();

  return (
    <>
      <PageHeader
        title={t('adminTaxRulesImports.impor-referensi-djp')}
        description={t('adminTaxRulesImports.berkas-resmi-djp-untuk-kode-transaksi-kode')}
      />
      <SubNav items={taxRulesNav} />
      <div className="space-y-6">
        <Panel
          title={t('adminTaxRulesImports.impor-terakhir-p0-terjadwal-mulai-p1', { p0: d.table, p1: fmt.date(d.from) })}
          description={t('adminTaxRulesImports.contoh-demo-ditinjau-nadia-putri-dan-diter')}
          action={<Button className="h-9" onClick={() => fakeAdminSave(t('adminTaxRulesImports.di-aplikasi-sungguhan-berkas-djp-dipilih-d'))}><Upload aria-hidden /> {t('adminTaxRulesImports.unggah-berkas-djp')}</Button>}
        >
          <Facts
            className="mb-5"
            items={[
              { label: t('adminTaxRulesImports.berkas'), value: <span className="flex items-center gap-1.5"><FileSpreadsheet className="size-4 text-muted-foreground" aria-hidden />{d.file}</span> },
              { label: t('adminTaxRulesImports.diambil-dari-djp'), value: <span className="num">{fmt.dateTime(d.retrieved)}</span> },
              { label: 'SHA-256', value: <span className="num">{d.sha256}</span> },
              { label: t('adminTaxRulesImports.rilis-sebelumnya'), value: d.previous },
              { label: t('adminTaxRules.mulai-berlaku'), value: <span className="num">{fmt.date(d.from)}</span> },
              { label: t('adminTaxRulesImports.pemeriksaan'), value: t('adminTaxRulesImports.tata-letak-dikenal') },
            ]}
          />
          <div className="relative overflow-x-auto rounded-md border">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pl-4 font-medium">{t('adminTaxRulesImports.perubahan')}</th>
                  <th scope="col" className="px-3 py-2 font-medium">{t('adminTaxRulesImports.kode')}</th>
                  <th scope="col" className="px-3 py-2 font-medium">{t('adminTaxRulesImports.label')}</th>
                  <th scope="col" className="py-2 pr-4 font-medium">{t('adminTaxRulesImports.catatan')}</th>
                </tr>
              </thead>
              <tbody>
                {d.added.map((a) => (
                  <tr key={a.code} className="border-b">
                    <td className="py-2.5 pl-4"><Pill tone="accent">{t('adminTaxRulesImports.ditambah')}</Pill></td>
                    <td className="num px-3">{a.code}</td>
                    <td className="px-3">{a.label}</td>
                    <td className="pr-4 text-muted-foreground">{t('adminTaxRulesImports.tersedia-untuk-faktur-yang-diunggah-mulai')} {fmt.date(d.from)}</td>
                  </tr>
                ))}
                {d.changed.map((c) => (
                  <tr key={c.code} className="border-b">
                    <td className="py-2.5 pl-4"><Pill>{t('adminTaxRulesImports.diubah')}</Pill></td>
                    <td className="num px-3">{c.code}</td>
                    <td className="px-3"><del className="text-muted-foreground">{c.from}</del> <span aria-label="menjadi">→</span> {c.to}</td>
                    <td className="pr-4 text-muted-foreground">{t('adminTaxRulesImports.label-lama-tetap-di-dokumen-terbit')}</td>
                  </tr>
                ))}
                {d.withdrawn.map((w) => (
                  <tr key={w.code}>
                    <td className="py-2.5 pl-4"><Pill tone="warning">{t('adminTaxRulesImports.ditarik')}</Pill></td>
                    <td className="num px-3">{w.code}</td>
                    <td className="px-3">{w.label}</td>
                    <td className="pr-4 text-muted-foreground">{t('adminTaxRulesImports.dipakai')} {w.usedBy} {t('adminTaxRulesImports.draf-di-beberapa-perusahaan-tetap-ada-di-r')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Notice tone="info" className="mt-4">
            {t('adminTaxRulesImports.jumlah-baris-34-35-satu-ekspor-contoh-lolo')} {d.withdrawn[0].code} {t('adminTaxRulesImports.sudah-menerima-pemberitahuan-aturan-pajak-')} <Link href="/admin/tax-rules/djp-unit-codes" className="font-medium underline underline-offset-2">{t('adminTaxRulesImports.satuan-ukur-djp')}</Link> {t('adminTaxRulesImports.di-pustaka')} </Notice>
        </Panel>

        <Panel title={t('adminTaxRulesImports.riwayat-impor')} flush>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2.5 pl-5 font-medium">{t('adminTaxRulesImports.diunggah')}</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">{t('adminTaxRulesImports.tabel')}</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">{t('adminTaxRulesImports.berkas')}</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">{t('adminTaxRulesImports.selisih')}</th>
                  <th scope="col" className="py-2.5 pr-5 font-medium">{t('adminTaxRulesImports.status')}</th>
                </tr>
              </thead>
              <tbody>
                {importHistory.map((h) => (
                  <tr key={h.at + h.table} className="border-b last:border-b-0">
                    <td className="num py-2.5 pl-5">{fmt.dateTime(h.at)}</td>
                    <td className="px-3">{h.table}</td>
                    <td className="px-3 text-muted-foreground">{h.file}</td>
                    <td className="px-3">{uiText(t, h.result)}</td>
                    <td className="pr-5">{uiText(t, h.state)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </>
  );
}
