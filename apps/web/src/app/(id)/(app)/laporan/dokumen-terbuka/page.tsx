'use client';

import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { invoiceStatus } from '@/components/doc-views';
import { NoDataYet, PageHeader, Panel, SubNav } from '@/components/kit';
import { balanceOf, invoices, partyById, settledOf, type Invoice } from '@/lib/demo-data';
import { date, num, rp } from '@/lib/format';
import { ExportButtons, Framework, reportNav } from '../report-frame';

const AS_OF = '2026-12-31';
const openDocs = (kind: Invoice['kind']) => invoices.filter((i) => i.kind === kind && ['posted', 'partial'].includes(invoiceStatus(i)));
const age = (due: string) => {
  const days = Math.round((Date.parse(AS_OF) - Date.parse(due)) / 86_400_000);
  return days <= 0 ? 'Belum jatuh tempo' : days <= 30 ? '1–30 hari' : days <= 60 ? '31–60 hari' : 'Lebih dari 60 hari';
};

function Section({ title, kind, ledger, account }: { title: string; kind: Invoice['kind']; ledger: number; account: string }) {
  const rows = openDocs(kind);
  const total = rows.reduce((s, i) => s + i.total - settledOf(i.id), 0);
  return (
    <Panel title={title} flush>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[680px] text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2.5 pl-5 font-medium">Dokumen</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Pihak</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Jatuh tempo</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Umur per 31 Des</th>
              <th scope="col" className="py-2.5 pr-5 text-right font-medium">Sisa (Rp)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i.id} className="border-b">
                <td className="py-2.5 pl-5"><Link href={`/${kind}/${i.id}`} className="num font-medium text-primary hover:underline">{i.id}</Link></td>
                <td className="px-3">{partyById(i.partyId)?.name}</td>
                <td className="num px-3">{date(i.dueDate)}</td>
                <td className="px-3 text-muted-foreground">{age(i.dueDate)}</td>
                <td className="num pr-5 text-right">{num(i.total - settledOf(i.id))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-muted/50 font-semibold">
              <td className="py-3 pl-5" colSpan={4}>Jumlah</td>
              <td className="num pr-5 text-right">{num(total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="flex items-center gap-2 border-t px-5 py-3 text-xs text-muted-foreground">
        <CheckCircle2 className="size-3.5 text-primary" aria-hidden />
        Sama dengan saldo akun {account} di buku besar ({rp(ledger)}).
      </p>
    </Panel>
  );
}

export default function OpenDocumentsPage() {
  return (
    <>
      <PageHeader title="Laporan" description="Faktur dan tagihan yang belum lunas per tanggal laporan, dihitung dari dokumen diposting dan pembayaran diposting." actions={<><Framework /><ExportButtons what="daftar dokumen belum lunas" /></>} />
      <SubNav items={reportNav} />
      <NoDataYet>
        <div className="space-y-6">
          <Section title="Piutang usaha" kind="penjualan" ledger={balanceOf('1-1020')} account="1-1020 Piutang usaha" />
          <Section title="Utang usaha" kind="pembelian" ledger={balanceOf('2-1010')} account="2-1010 Utang usaha" />
        </div>
      </NoDataYet>
    </>
  );
}
