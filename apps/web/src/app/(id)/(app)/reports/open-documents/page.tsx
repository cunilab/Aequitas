'use client';

import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { invoiceStatus } from '@/components/doc-views';
import { NoDataYet, PageHeader, Panel, SubNav } from '@/components/kit';
import { balanceOf, invoices, partyById, settledOf, type Invoice } from '@/lib/demo-data';
import { date, num, rp } from '@/lib/format';
import { ExportButtons, Framework } from '../report-frame';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const AS_OF = '2026-12-31';
const openDocs = (kind: Invoice['kind']) => invoices.filter((i) => i.kind === kind && ['posted', 'partial'].includes(invoiceStatus(i)));
const age = (due: string) => {
  const days = Math.round((Date.parse(AS_OF) - Date.parse(due)) / 86_400_000);
  return days <= 0 ? 'reportsOpenDocuments.belum-jatuh-tempo' : days <= 30 ? 'reportsOpenDocuments.hari-1-30' : days <= 60 ? 'reportsOpenDocuments.hari-31-60' : 'reportsOpenDocuments.lebih-dari-60';
};

function Section({ title, kind, ledger, account }: { title: string; kind: Invoice['kind']; ledger: number; account: string }) {
  const t = useTranslations();
  const fmt = useFormat();

  const rows = openDocs(kind);
  const total = rows.reduce((s, i) => s + i.total - settledOf(i.id), 0);
  return (
    <Panel title={title} flush>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[680px] text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2.5 pl-5 font-medium">{t('reportsOpenDocuments.dokumen')}</th>
              <th scope="col" className="px-3 py-2.5 font-medium">{t('reportsOpenDocuments.pihak')}</th>
              <th scope="col" className="px-3 py-2.5 font-medium">{t('reportsOpenDocuments.jatuh-tempo')}</th>
              <th scope="col" className="px-3 py-2.5 font-medium">{t('reportsOpenDocuments.umur-per-31-des')}</th>
              <th scope="col" className="py-2.5 pr-5 text-right font-medium">{t('reportsOpenDocuments.sisa-rp')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i.id} className="border-b">
                <td className="py-2.5 pl-5"><Link href={`/${kind}/${i.id}`} className="num font-medium text-primary hover:underline">{i.id}</Link></td>
                <td className="px-3">{partyById(i.partyId)?.name}</td>
                <td className="num px-3">{fmt.date(i.dueDate)}</td>
                <td className="px-3 text-muted-foreground">{t(age(i.dueDate))}</td>
                <td className="num pr-5 text-right">{num(i.total - settledOf(i.id))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-muted/50 font-semibold">
              <td className="py-3 pl-5" colSpan={4}>{t('reportsOpenDocuments.jumlah')}</td>
              <td className="num pr-5 text-right">{num(total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="flex items-center gap-2 border-t px-5 py-3 text-xs text-muted-foreground">
        <CheckCircle2 className="size-3.5 text-primary" aria-hidden />
        {t('reportsOpenDocuments.sama-dengan-saldo-akun')} {account} {t('reportsOpenDocuments.di-buku-besar')}{rp(ledger)}).
      </p>
    </Panel>
  );
}

export default function OpenDocumentsPage() {
  const t = useTranslations();

  return (
    <>
      <PageHeader title={t('reportsOpenDocuments.laporan')} description={t('reportsOpenDocuments.faktur-dan-tagihan-yang-belum-lunas-per-ta')} actions={<><Framework /><ExportButtons what="daftar dokumen belum lunas" /></>} />
      <SubNav items={[
        { href: '/reports/financial-position', label: t('reportsReportFrame.posisi-keuangan') },
        { href: '/reports/income-statement', label: t('reportsReportFrame.laba-rugi') },
        { href: '/reports/notes', label: t('reportsReportFrame.catatan-calk') },
        { href: '/reports/open-documents', label: t('reportsReportFrame.dokumen-belum-lunas') },
      ]} />
      <NoDataYet>
        <div className="space-y-6">
          <Section title={t('reportsOpenDocuments.piutang-usaha')} kind="sales" ledger={balanceOf('1-1020')} account="1-1020 Piutang usaha" />
          <Section title={t('reportsOpenDocuments.utang-usaha')} kind="purchases" ledger={balanceOf('2-1010')} account="2-1010 Utang usaha" />
        </div>
      </NoDataYet>
    </>
  );
}
