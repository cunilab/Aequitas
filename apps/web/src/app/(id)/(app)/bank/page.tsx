'use client';

import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { NoDataYet, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { balanceOf, bankStatement } from '@/lib/demo-data';
import { date, num, rp } from '@/lib/format';
import { bankNav } from './nav';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const outstanding = bankStatement.outstanding.reduce((s, o) => s + o.amount, 0);
const book = balanceOf('1-1010');
const adjustedBank = bankStatement.closingBalance + outstanding;

export default function BankPage() {
  const t = useTranslations();
  const fmt = useFormat();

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
        title={t('bank.bank')}
        description={`Kertas kerja rekonsiliasi ${bankStatement.account}, 31 Des 2026. Kertas kerja ini tidak membuat jurnal.`}
      />
      <SubNav items={bankNav} />
      <NoDataYet>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <Panel title={t('bank.rekonsiliasi')} flush>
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
              <CheckCircle2 className="size-4" aria-hidden /> {t('bank.selisih')} {rp(adjustedBank - book)}{t('bank.bank-dan-buku-cocok')} </p>
          </Panel>

          <Panel title={t('bank.mutasi-rekening-koran')} description={t('bank.dari-csv-yang-diunggah-31-des-2026')} flush>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">{t('bank.tanggal')}</TableHead>
                  <TableHead>{t('bank.uraian-bank')}</TableHead>
                  <TableHead className="text-right">{t('bank.jumlah-rp')}</TableHead>
                  <TableHead className="pr-5">{t('bank.dicocokkan')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bankStatement.lines.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="num pl-5 text-muted-foreground">{fmt.date(l.date)}</TableCell>
                    <TableCell className="max-w-[24ch] truncate">{l.description}</TableCell>
                    <TableCell className="num text-right">{num(l.amount)}</TableCell>
                    <TableCell className="pr-5">
                      <Link href={`/journal/${l.matchedEntryId}`} className="num text-sm text-primary hover:underline">{l.matchedEntryId}</Link>
                    </TableCell>
                  </TableRow>
                ))}
                {bankStatement.outstanding.map((o) => (
                  <TableRow key={o.entryId} className="bg-warning-soft/60">
                    <TableCell className="num pl-5 text-muted-foreground">{fmt.date(o.date)}</TableCell>
                    <TableCell className="max-w-[24ch] truncate">{o.description}</TableCell>
                    <TableCell className="num text-right">{num(o.amount)}</TableCell>
                    <TableCell className="pr-5"><Pill tone="warning">{t('bank.belum-di-bank')}</Pill></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
        </div>
        <p className="mt-4 max-w-[80ch] text-xs leading-relaxed text-muted-foreground">
          {t('bank.mencocokkan-baris-tidak-memposting-apa-pun')} </p>
      </NoDataYet>
    </>
  );
}
