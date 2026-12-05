'use client';

import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { NoDataYet, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { balanceOf, bankStatement } from '@/lib/demo-data';
import { date, num, rp } from '@/lib/format';
import { bankNav } from './nav';

const outstanding = bankStatement.outstanding.reduce((s, o) => s + o.amount, 0);
const book = balanceOf('1-1010');
const adjustedBank = bankStatement.closingBalance + outstanding;

export default function BankPage() {
  const rows: [string, number, 'item' | 'total'][] = [
    ['Saldo menurut rekening koran', bankStatement.closingBalance, 'item'],
    ['Dikurangi pembayaran dalam perjalanan (setoran PPN)', outstanding, 'item'],
    ['Saldo bank disesuaikan', adjustedBank, 'total'],
    ['Saldo Kas di buku besar', book, 'item'],
    ['Penyesuaian buku', 0, 'item'],
    ['Saldo buku disesuaikan', book, 'total'],
  ];
  return (
    <>
      <PageHeader
        title="Bank"
        description={`Kertas kerja rekonsiliasi ${bankStatement.account}, 31 Des 2026. Kertas kerja ini tidak membuat jurnal.`}
      />
      <SubNav items={bankNav} />
      <NoDataYet>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <Panel title="Rekonsiliasi" flush>
            <table className="w-full text-sm">
              <tbody>
                {rows.map(([label, value, kind], i) => (
                  <tr key={i} className={kind === 'total' ? 'border-y bg-muted/50 font-semibold' : ''}>
                    <td className="px-5 py-2.5">{label}</td>
                    <td className="num px-5 py-2.5 text-right">{rp(value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="flex items-center gap-2 bg-accent px-5 py-3 text-sm text-accent-foreground" role="status">
              <CheckCircle2 className="size-4" aria-hidden /> Selisih {rp(adjustedBank - book)}. Bank dan buku cocok.
            </p>
          </Panel>

          <Panel title="Mutasi rekening koran" description="Dari CSV yang diunggah 31 Des 2026." flush>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Tanggal</TableHead>
                  <TableHead>Uraian bank</TableHead>
                  <TableHead className="text-right">Jumlah (Rp)</TableHead>
                  <TableHead className="pr-5">Dicocokkan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bankStatement.lines.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="num pl-5 text-muted-foreground">{date(l.date)}</TableCell>
                    <TableCell className="max-w-[24ch] truncate">{l.description}</TableCell>
                    <TableCell className="num text-right">{num(l.amount)}</TableCell>
                    <TableCell className="pr-5">
                      <Link href={`/journal/${l.matchedEntryId}`} className="num text-sm text-primary hover:underline">{l.matchedEntryId}</Link>
                    </TableCell>
                  </TableRow>
                ))}
                {bankStatement.outstanding.map((o) => (
                  <TableRow key={o.entryId} className="bg-warning-soft/60">
                    <TableCell className="num pl-5 text-muted-foreground">{date(o.date)}</TableCell>
                    <TableCell className="max-w-[24ch] truncate">{o.description}</TableCell>
                    <TableCell className="num text-right">{num(o.amount)}</TableCell>
                    <TableCell className="pr-5"><Pill tone="warning">Belum di bank</Pill></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
        </div>
        <p className="mt-4 max-w-[80ch] text-xs leading-relaxed text-muted-foreground">
          Mencocokkan baris tidak memposting apa pun. Biaya bank yang baru terlihat di rekening koran perlu dicatat sebagai jurnal baru oleh Penyusun dan diposting oleh Peninjau.
        </p>
      </NoDataYet>
    </>
  );
}
