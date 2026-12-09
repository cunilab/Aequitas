'use client';

import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { NoDataYet, PageHeader, SubNav } from '@/components/kit';
import { ExportButtons } from '@/app/(id)/(app)/reports/report-frame';
import { trialBalance } from '@/lib/demo-data';
import { num, rp } from '@/lib/format';
import { ledgerNav } from '../nav';
import { useTranslations } from 'next-intl';

const tb = trialBalance();

export default function TrialBalancePage() {
  const t = useTranslations();

  return (
    <>
      <PageHeader title={t('ledgerTrialBalance.buku-besar')} actions={<ExportButtons what="neraca saldo" />} description={t('ledgerTrialBalance.neraca-saldo-per-31-des-2026-dari-entri-ya')} />
      <SubNav items={ledgerNav} />
      <NoDataYet>
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-28 pl-5">{t('ledgerTrialBalance.kode')}</TableHead>
                <TableHead>{t('ledgerTrialBalance.akun')}</TableHead>
                <TableHead className="w-48 text-right">{t('ledgerTrialBalance.debit-rp')}</TableHead>
                <TableHead className="w-48 pr-5 text-right">{t('ledgerTrialBalance.kredit-rp')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tb.rows.map((r) => (
                <TableRow key={r.account.code}>
                  <TableCell className="num pl-5 text-muted-foreground">{r.account.code}</TableCell>
                  <TableCell>
                    <Link href={`/ledger?account=${r.account.code}`} className="hover:underline">{r.account.name}</Link>
                  </TableCell>
                  <TableCell className="num text-right">{r.debit ? num(r.debit) : ''}</TableCell>
                  <TableCell className="num pr-5 text-right">{r.credit ? num(r.credit) : ''}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell className="pl-5" />
                <TableCell className="font-medium">{t('ledgerTrialBalance.jumlah')}</TableCell>
                <TableCell className="num text-right font-semibold">{num(tb.debit)}</TableCell>
                <TableCell className="num pr-5 text-right font-semibold">{num(tb.credit)}</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
          <p className="flex items-center gap-2 border-t bg-accent px-5 py-3 text-sm text-accent-foreground" role="status">
            <CheckCircle2 className="size-4" aria-hidden />
            {t('ledgerTrialBalance.debit')} {rp(tb.debit)} {t('ledgerTrialBalance.sama-dengan-kredit')} {rp(tb.credit)}{t('ledgerTrialBalance.ppn-keluaran-dan-ppn-masukan-sudah-disetor')} </p>
        </div>
      </NoDataYet>
    </>
  );
}
